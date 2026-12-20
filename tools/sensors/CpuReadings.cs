using System;
using System.Runtime.InteropServices;

// Reevaluate candidates each sample. A sensor may exist before it has a value.
internal struct CpuReadings
{
    private float? package, die, peakCore, averageClock, effectiveClock;
    private float coreSum, effectiveSum;
    private int coreCount, effectiveCount;
    public float? Temperature { get { return package ?? die ?? peakCore; } }
    public float? Clock
    {
        get
        {
            if (averageClock.HasValue) return averageClock;
            if (coreCount > 0) return coreSum / coreCount;
            if (effectiveClock.HasValue) return effectiveClock;
            return effectiveCount > 0 ? effectiveSum / effectiveCount : (float?)null;
        }
    }

    private static bool Has(string name, string key)
    {
        return name.IndexOf(key, StringComparison.OrdinalIgnoreCase) >= 0;
    }

    public void AddTemperature(string name, float value)
    {
        if (!(value > 0 && value <= 125) || Has(name, "distance") || Has(name, "limit") ||
            Has(name, "offset") || Has(name, "tjmax") || Has(name, "graphics")) return;
        if (Has(name, "package") || Has(name, "Tctl")) package = value;
        else if (Has(name, "Tdie") || Has(name, "CPU Die") || Has(name, "CPU Core Average") ||
                 name.Equals("CPU", StringComparison.OrdinalIgnoreCase)) die = value;
        else if (Has(name, "core") || Has(name, "CCD") || Has(name, "CPU Temp"))
            peakCore = Math.Max(peakCore ?? value, value);
    }

    public void AddClock(string name, float value)
    {
        if (!(value > 0 && value <= 12000) || Has(name, "uncore") || Has(name, "bus") ||
            Has(name, "ring") || Has(name, "GPU") || Has(name, "graphics") ||
            Has(name, "memory") || Has(name, "fabric") || Has(name, "limit")) return;
        if (!Has(name, "core") && !Has(name, "CPU Clock") && !Has(name, "CPU Frequency")) return;
        bool average = Has(name, "Average") || Has(name, "Avg");
        if (Has(name, "Effective"))
        {
            if (average) effectiveClock = value;
            else { effectiveSum += value; effectiveCount++; }
        }
        else if (average) averageClock = value;
        else { coreSum += value; coreCount++; }
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct ProcessorPower
    {
        public uint Number, MaxMhz, CurrentMhz, MhzLimit, MaxIdleState, CurrentIdleState;
    }

    [DllImport("powrprof.dll")]
    [DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
    private static extern uint CallNtPowerInformation(int level, IntPtr input, uint inputSize,
        [Out] ProcessorPower[] processors, uint outputSize);

    private static ProcessorPower[] processors;
    public static float? WindowsClock()
    {
        try
        {
            if (processors == null) processors = new ProcessorPower[Environment.ProcessorCount];
            if (CallNtPowerInformation(11, IntPtr.Zero, 0, processors,
                (uint)(processors.Length * Marshal.SizeOf(typeof(ProcessorPower)))) != 0) return null;
            float sum = 0;
            int count = 0;
            foreach (var processor in processors)
                if (processor.CurrentMhz > 0 && processor.CurrentMhz <= 12000)
                {
                    sum += processor.CurrentMhz;
                    count++;
                }
            if (count > 0) return sum / count;
        }
        catch (ExternalException) { }
        catch (DllNotFoundException) { }
        catch (EntryPointNotFoundException) { }
        return null;
    }
}
