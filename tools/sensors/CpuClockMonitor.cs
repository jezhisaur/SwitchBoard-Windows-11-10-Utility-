using System;
using System.Runtime.InteropServices;

// Lives only for the lifetime of the existing sensor stream.
internal sealed class CpuClockMonitor : IDisposable
{
    [StructLayout(LayoutKind.Sequential)]
    private struct ProcessorPower
    {
        public uint Number, MaxMhz, CurrentMhz, MhzLimit, MaxIdleState, CurrentIdleState;
    }

    [StructLayout(LayoutKind.Explicit)]
    private struct CounterValue
    {
        [FieldOffset(0)] public uint Status;
        [FieldOffset(8)] public double Value;
    }

    [DllImport("powrprof.dll"), DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
    private static extern uint CallNtPowerInformation(int level, IntPtr input, uint inputSize,
        [Out] ProcessorPower[] processors, uint outputSize);

    [DllImport("pdh.dll", ExactSpelling = true), DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
    private static extern uint PdhOpenQueryW(IntPtr source, IntPtr user, out IntPtr query);
    [DllImport("pdh.dll", ExactSpelling = true, CharSet = CharSet.Unicode), DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
    private static extern uint PdhAddEnglishCounterW(IntPtr query, string path, IntPtr user, out IntPtr counter);
    [DllImport("pdh.dll"), DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
    private static extern uint PdhCollectQueryData(IntPtr query);
    [DllImport("pdh.dll"), DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
    private static extern uint PdhGetFormattedCounterValue(IntPtr counter, uint format, IntPtr type, out CounterValue result);
    [DllImport("pdh.dll"), DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
    private static extern uint PdhCloseQuery(IntPtr query);

    private ProcessorPower[] processors;
    private IntPtr query, performance, frequency;
    private DateTime retryAfter;
    private int invalidSamples, steady;
    private float? previous, previousCore;
    private int coreLife;
    private bool warming;
    public string Source { get; private set; }

    private static float? Valid(double value)
    {
        return value > 0 && value <= 12000 ? (float)value : (float?)null;
    }

    private float? ReadPower(out float? nominal)
    {
        nominal = null;
        try
        {
            if (processors == null) processors = new ProcessorPower[Environment.ProcessorCount];
            if (CallNtPowerInformation(11, IntPtr.Zero, 0, processors,
                (uint)(processors.Length * Marshal.SizeOf(typeof(ProcessorPower)))) != 0) return null;
            double sum = 0;
            int count = 0;
            foreach (var cpu in processors)
            {
                if (Valid(cpu.MaxMhz).HasValue && cpu.MaxMhz > (nominal ?? 0)) nominal = cpu.MaxMhz;
                if (Valid(cpu.CurrentMhz).HasValue) { sum += cpu.CurrentMhz; count++; }
            }
            if (count > 0) return Valid(sum / count);
        }
        catch (ExternalException) { }
        catch (DllNotFoundException) { }
        catch (EntryPointNotFoundException) { }
        return null;
    }

    private static double? Counter(IntPtr handle)
    {
        CounterValue sample;
        // PDH_FMT_DOUBLE | PDH_FMT_NOCAP100. Turbo can exceed 100% of nominal.
        if (handle == IntPtr.Zero || PdhGetFormattedCounterValue(handle, 0x8200, IntPtr.Zero, out sample) != 0 ||
            sample.Status > 1 || !(sample.Value > 0 && sample.Value <= 12000)) return null;
        return sample.Value;
    }

    private void BackOff()
    {
        Dispose();
        invalidSamples = 0;
        retryAfter = DateTime.UtcNow.AddMinutes(1);
    }

    private void SampleWindows(out double? percent, out float? mhz)
    {
        percent = null;
        mhz = null;
        warming = false;
        if (DateTime.UtcNow < retryAfter) return;
        try
        {
            bool first = query == IntPtr.Zero;
            if (first)
            {
                IntPtr opened;
                if (PdhOpenQueryW(IntPtr.Zero, IntPtr.Zero, out opened) != 0) { BackOff(); return; }
                query = opened;
                const string prefix = @"\Processor Information(_Total)\";
                if (PdhAddEnglishCounterW(query, prefix + "% Processor Performance", IntPtr.Zero, out performance) != 0)
                    performance = IntPtr.Zero;
                if (PdhAddEnglishCounterW(query, prefix + "Processor Frequency", IntPtr.Zero, out frequency) != 0)
                    frequency = IntPtr.Zero;
            }
            if (PdhCollectQueryData(query) != 0) { BackOff(); return; }
            // A performance ratio needs two points. Never sleep or block the first sample.
            warming = first && performance != IntPtr.Zero;
            if (!first) percent = Counter(performance);
            var value = Counter(frequency);
            if (value.HasValue) mhz = Valid(value.Value);
            if (percent.HasValue) invalidSamples = 0;
            else if (performance != IntPtr.Zero && ++invalidSamples >= 5) BackOff();
            else if (!mhz.HasValue && performance == IntPtr.Zero) BackOff();
        }
        catch (ExternalException) { BackOff(); }
        catch (DllNotFoundException) { BackOff(); }
        catch (EntryPointNotFoundException) { BackOff(); }
    }

    private bool Track(CpuReadings data)
    {
        float? direct = data.Clock;
        bool same = direct.HasValue && previous.HasValue && Math.Abs(direct.Value - previous.Value) < 1;
        steady = same ? Math.Min(steady + 1, 3) : 0;
        if (!same || !data.CoreClock.HasValue) coreLife = 0;
        else if (previousCore.HasValue && Math.Abs(data.CoreClock.Value - previousCore.Value) >= 1) coreLife = 2;
        else if (coreLife > 0) coreLife--;
        previous = direct;
        previousCore = data.CoreClock;
        return !direct.HasValue || (steady >= 2 && coreLife == 0);
    }

    private float? Select(CpuReadings data, bool probe, float? nominal, float? power, double? percent, float? frequencyMhz)
    {
        Source = data.DirectClock.HasValue ? "sensor" : "effective";
        if (!probe) return coreLife > 0 ? data.CoreClock : data.Clock;
        // A stable clock away from the nominal frequency may be a real fixed multiplier.
        if (data.Clock.HasValue && nominal.HasValue &&
            Math.Abs(data.Clock.Value - nominal.Value) > Math.Max(20, nominal.Value * 0.01))
            return data.Clock;
        if (nominal.HasValue && percent.HasValue)
        {
            var estimate = Valid(nominal.Value * percent.Value / 100.0);
            // A flat 100% counter provides no evidence against a real sensor clock.
            if (estimate.HasValue && Math.Abs(percent.Value - 100) > 0.01)
            {
                Source = "performance";
                return estimate;
            }
        }
        if (data.EffectiveClock.HasValue) { Source = "effective"; return data.EffectiveClock; }
        if (data.DirectClock.HasValue && !nominal.HasValue) return data.DirectClock;
        Source = warming ? "warming" : "reported";
        if (frequencyMhz.HasValue && frequencyMhz != nominal) return frequencyMhz;
        return power ?? frequencyMhz ?? data.DirectClock;
    }

    internal float? Read(CpuReadings data)
    {
        bool probe = Track(data);
        if (!probe) { Dispose(); return Select(data, false, null, null, null, null); }
        float? nominal, mhz;
        double? percent;
        var power = ReadPower(out nominal);
        SampleWindows(out percent, out mhz);
        return Select(data, true, nominal, power, percent, mhz);
    }

    internal float? SelectSample(CpuReadings data, float? nominal, float? power, double? percent, float? frequencyMhz)
    {
        return Select(data, Track(data), nominal, power, percent, frequencyMhz);
    }

    public void Dispose()
    {
        if (query != IntPtr.Zero) PdhCloseQuery(query);
        query = performance = frequency = IntPtr.Zero;
    }
}
