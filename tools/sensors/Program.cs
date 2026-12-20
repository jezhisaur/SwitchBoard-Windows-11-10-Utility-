using LibreHardwareMonitor.Hardware;
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.Linq;
using System.Management;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

internal static class Program
{
    private const int NvmlSuccess = 0;
    private const int NvmlTemperatureGpu = 0;
    private const int NvmlClockGraphics = 0;
    private const int NvmlClockMemory = 2;

    [DllImport("nvml.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern int nvmlInit_v2();

    [DllImport("nvml.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern int nvmlShutdown();

    [DllImport("nvml.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern int nvmlDeviceGetCount_v2(out uint count);

    [DllImport("nvml.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern int nvmlDeviceGetHandleByIndex_v2(uint index, out IntPtr device);

    [DllImport("nvml.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern int nvmlDeviceGetName(IntPtr device, StringBuilder name, uint length);

    [DllImport("nvml.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern int nvmlDeviceGetTemperature(IntPtr device, int sensorType, out uint temperature);

    [DllImport("nvml.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern int nvmlDeviceGetClockInfo(IntPtr device, int clockType, out uint clock);

    [DllImport("nvml.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern int nvmlDeviceGetUtilizationRates(IntPtr device, out NvmlUtilization utilization);

    [DllImport("nvml.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern int nvmlDeviceGetMemoryInfo(IntPtr device, out NvmlMemory memory);

    [StructLayout(LayoutKind.Sequential)]
    private struct NvmlUtilization
    {
        public uint Gpu;
        public uint Memory;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct NvmlMemory
    {
        public ulong Total;
        public ulong Free;
        public ulong Used;
    }

    private sealed class NvmlGpu
    {
        public IntPtr Handle;
        public string NameJson;
    }

    private sealed class GpuSensorSet
    {
        public IHardware Hardware;
        public string NameJson;
        public ISensor Temperature;
        public ISensor CoreClock;
        public ISensor MemoryClock;
        public ISensor Load;
        public ISensor MemoryUsed;
        public ISensor MemoryTotal;
    }

    private static readonly StringBuilder Builder = new StringBuilder(768);
    private static Computer _computer;
    private static IHardware _cpu;
    private static string _cpuNameJson = "";
    private static readonly List<GpuSensorSet> LhmGpus = new List<GpuSensorSet>();
    private static readonly List<NvmlGpu> NvmlGpus = new List<NvmlGpu>();
    private static bool _nvmlReady;
    private static int _lhmGpuRotation;

    private static string Number(float? value, string format)
    {
        return value.HasValue && !float.IsInfinity(value.Value) && !float.IsNaN(value.Value) ? value.Value.ToString(format, CultureInfo.InvariantCulture) : "null";
    }

    private static string Json(string value)
    {
        var builder = new StringBuilder(value.Length + 8);
        foreach (var character in value)
        {
            switch (character)
            {
                case '"': builder.Append("\\\""); break;
                case '\\': builder.Append("\\\\"); break;
                case '\n': builder.Append("\\n"); break;
                case '\r': builder.Append("\\r"); break;
                case '\t': builder.Append("\\t"); break;
                default:
                    if (character < 32) builder.Append("\\u").Append(((int)character).ToString("x4"));
                    else builder.Append(character);
                    break;
            }
        }
        return builder.ToString();
    }

    private static bool IsGpu(HardwareType type)
    {
        return type == HardwareType.GpuNvidia ||
               type == HardwareType.GpuAmd ||
               type == HardwareType.GpuIntel;
    }

    private static bool TryInitializeNvml()
    {
        try
        {
            if (nvmlInit_v2() != NvmlSuccess) return false;
            if (nvmlDeviceGetCount_v2(out var count) != NvmlSuccess || count == 0)
            {
                nvmlShutdown();
                return false;
            }

            var gpus = new List<NvmlGpu>((int)count);
            for (uint index = 0; index < count; index++)
            {
                if (nvmlDeviceGetHandleByIndex_v2(index, out var handle) != NvmlSuccess) continue;
                var name = new StringBuilder(96);
                if (nvmlDeviceGetName(handle, name, (uint)name.Capacity) != NvmlSuccess)
                {
                    name.Clear().Append("NVIDIA GPU");
                }
                gpus.Add(new NvmlGpu { Handle = handle, NameJson = Json(name.ToString()) });
            }

            if (gpus.Count == 0)
            {
                nvmlShutdown();
                return false;
            }

            NvmlGpus.AddRange(gpus);
            _nvmlReady = true;
            return true;
        }
        catch
        {
            return false;
        }
    }

    private static DateTime _nextLenovoProbe;
    private static ManagementObject _gameZone;

    // Read the firmware's CPU-specific property. Numbered fan sensors vary by model.
    private static float? LenovoTemperature()
    {
        if (DateTime.UtcNow < _nextLenovoProbe) return null;
        try
        {
            if (_gameZone == null)
            {
                using (var search = new ManagementObjectSearcher(@"root\WMI", "SELECT * FROM LENOVO_GAMEZONE_DATA"))
                using (var devices = search.Get())
                    foreach (ManagementObject device in devices)
                    {
                        _gameZone = device;
                        break;
                    }
            }
            if (_gameZone != null)
            {
                using (var output = _gameZone.InvokeMethod("GetCPUTemp", null, null))
                {
                    float value = Convert.ToSingle(output["Data"]);
                    if (value > 0 && value <= 125) return value;
                }
            }
        }
        catch (ManagementException) { }
        catch (UnauthorizedAccessException) { }
        catch (COMException) { }
        _gameZone?.Dispose();
        _gameZone = null;
        _nextLenovoProbe = DateTime.UtcNow.AddMinutes(1);
        return null;
    }

    private static void ReadCpu(IHardware hardware, ref CpuReadings readings, ref float? load)
    {
        try
        {
            hardware.Update();
            foreach (var sensor in hardware.Sensors)
            {
                var value = sensor.Value;
                if (!value.HasValue) continue;
                if (sensor.SensorType == SensorType.Temperature) readings.AddTemperature(sensor.Name, value.Value);
                else if (sensor.SensorType == SensorType.Clock) readings.AddClock(sensor.Name, value.Value);
                else if (sensor.SensorType == SensorType.Load && sensor.Name.IndexOf("Total", StringComparison.OrdinalIgnoreCase) >= 0)
                    load = value;
            }
        }
        catch (Exception) { /* Other providers can still return readings. */ }
        foreach (var child in hardware.SubHardware) ReadCpu(child, ref readings, ref load);
    }

    private static void ResolveGpuSensors(GpuSensorSet set)
    {
        set.Temperature = set.Hardware.Sensors
            .Where(sensor => sensor.SensorType == SensorType.Temperature)
            .OrderByDescending(sensor =>
                sensor.Name.IndexOf("GPU Core", StringComparison.OrdinalIgnoreCase) >= 0)
            .FirstOrDefault();
        set.CoreClock = set.Hardware.Sensors.FirstOrDefault(sensor =>
            sensor.SensorType == SensorType.Clock &&
            sensor.Name.IndexOf("GPU Core", StringComparison.OrdinalIgnoreCase) >= 0);
        set.MemoryClock = set.Hardware.Sensors.FirstOrDefault(sensor =>
            sensor.SensorType == SensorType.Clock &&
            sensor.Name.IndexOf("GPU Memory", StringComparison.OrdinalIgnoreCase) >= 0);
        set.Load = set.Hardware.Sensors.FirstOrDefault(sensor =>
            sensor.SensorType == SensorType.Load &&
            sensor.Name.IndexOf("GPU Core", StringComparison.OrdinalIgnoreCase) >= 0);
        set.MemoryUsed = set.Hardware.Sensors.FirstOrDefault(sensor =>
            sensor.SensorType == SensorType.SmallData &&
            (sensor.Name.IndexOf("GPU Memory Used", StringComparison.OrdinalIgnoreCase) >= 0 ||
             sensor.Name.IndexOf("D3D Dedicated Memory Used", StringComparison.OrdinalIgnoreCase) >= 0 ||
             sensor.Name.IndexOf("GPU Memory Allocated", StringComparison.OrdinalIgnoreCase) >= 0));
        set.MemoryTotal = set.Hardware.Sensors.FirstOrDefault(sensor =>
            sensor.SensorType == SensorType.SmallData &&
            sensor.Name.IndexOf("GPU Memory Total", StringComparison.OrdinalIgnoreCase) >= 0);
    }

    private static void BuildLhmGpuList()
    {
        LhmGpus.Clear();
        _lhmGpuRotation = 0;
        foreach (var hardware in _computer.Hardware)
        {
            if (!IsGpu(hardware.HardwareType)) continue;
            if (_nvmlReady && hardware.HardwareType == HardwareType.GpuNvidia) continue;

            try { hardware.Update(); } catch (Exception) { continue; }
            var set = new GpuSensorSet
            {
                Hardware = hardware,
                NameJson = Json(hardware.Name)
            };
            ResolveGpuSensors(set);
            LhmGpus.Add(set);
        }
    }

    private static void Initialize()
    {
        _cpu = _computer.Hardware.FirstOrDefault(hardware => hardware.HardwareType == HardwareType.Cpu);
        if (_cpu != null)
        {
            _cpuNameJson = Json(_cpu.Name);
        }

        _nvmlReady = TryInitializeNvml();
        BuildLhmGpuList();
    }

    private static void AppendGpu(
        StringBuilder builder,
        string nameJson,
        float? temperature,
        float? coreClock,
        float? memoryClock,
        float? load,
        float? memoryUsed,
        float? memoryTotal,
        ref bool first)
    {
        if (!first) builder.Append(',');
        first = false;
        builder.Append("{\"name\":\"").Append(nameJson).Append("\"");
        builder.Append(",\"temperatureC\":").Append(Number(temperature, "0.0"));
        builder.Append(",\"coreClockMhz\":").Append(Number(coreClock, "0"));
        builder.Append(",\"memoryClockMhz\":").Append(Number(memoryClock, "0"));
        builder.Append(",\"utilizationPercent\":").Append(Number(load, "0"));
        builder.Append(",\"memoryUsedMb\":").Append(Number(memoryUsed, "0"));
        builder.Append(",\"memoryTotalMb\":").Append(Number(memoryTotal, "0"));
        builder.Append('}');
    }

    private static void AppendNvmlGpu(NvmlGpu gpu, ref bool first)
    {
        float? temperature = null;
        float? coreClock = null;
        float? memoryClock = null;
        float? load = null;
        float? memoryUsed = null;
        float? memoryTotal = null;

        if (nvmlDeviceGetTemperature(gpu.Handle, NvmlTemperatureGpu, out var value) == NvmlSuccess)
        {
            temperature = value;
        }
        if (nvmlDeviceGetClockInfo(gpu.Handle, NvmlClockGraphics, out value) == NvmlSuccess)
        {
            coreClock = value;
        }
        if (nvmlDeviceGetClockInfo(gpu.Handle, NvmlClockMemory, out value) == NvmlSuccess)
        {
            memoryClock = value;
        }
        if (nvmlDeviceGetUtilizationRates(gpu.Handle, out var utilization) == NvmlSuccess)
        {
            load = utilization.Gpu;
        }
        if (nvmlDeviceGetMemoryInfo(gpu.Handle, out var memory) == NvmlSuccess)
        {
            memoryUsed = (float)memory.Used / 1048576f;
            memoryTotal = (float)memory.Total / 1048576f;
        }

        AppendGpu(
            Builder,
            gpu.NameJson,
            temperature,
            coreClock,
            memoryClock,
            load,
            memoryUsed,
            memoryTotal,
            ref first);
    }

    private static void AppendLhmGpu(GpuSensorSet gpu, ref bool first)
    {
        AppendGpu(
            Builder,
            gpu.NameJson,
            gpu.Temperature?.Value,
            gpu.CoreClock?.Value,
            gpu.MemoryClock?.Value,
            gpu.Load?.Value,
            gpu.MemoryUsed?.Value,
            gpu.MemoryTotal?.Value,
            ref first);
    }

    private static string ReadSample()
    {
        Builder.Clear();
        Builder.Append("{\"cpuName\":\"").Append(_cpuNameJson).Append("\"");

        var readings = new CpuReadings();
        float? cpuLoad = null;
        if (_cpu != null) ReadCpu(_cpu, ref readings, ref cpuLoad);
        float? cpuTemperature = readings.Temperature;
        if (!cpuTemperature.HasValue)
        {
            try { cpuTemperature = LenovoTemperature(); }
            catch (Exception) { _nextLenovoProbe = DateTime.UtcNow.AddMinutes(1); }
        }
        float? cpuClock = readings.Clock ?? CpuReadings.WindowsClock();

        Builder.Append(",\"cpuTempC\":").Append(Number(cpuTemperature, "0.0"));
        Builder.Append(",\"cpuClockMhz\":").Append(Number(cpuClock, "0"));
        Builder.Append(",\"cpuLoad\":").Append(Number(cpuLoad, "0"));
        Builder.Append(",\"nativeNvidia\":").Append(_nvmlReady && NvmlGpus.Count > 0 ? "true" : "false");
        Builder.Append(",\"gpus\":[");

        var first = true;
        if (_nvmlReady)
        {
            foreach (var gpu in NvmlGpus)
            {
                AppendNvmlGpu(gpu, ref first);
            }
        }

        if (LhmGpus.Count > 0)
        {
            var active = LhmGpus[_lhmGpuRotation % LhmGpus.Count];
            try { active.Hardware.Update(); } catch (Exception) { /* Retry next sample. */ }
            if (active.Temperature == null ||
                active.CoreClock == null ||
                active.MemoryClock == null ||
                active.Load == null ||
                active.MemoryUsed == null ||
                active.MemoryTotal == null)
            {
                ResolveGpuSensors(active);
            }
            _lhmGpuRotation++;

            foreach (var gpu in LhmGpus)
            {
                AppendLhmGpu(gpu, ref first);
            }
        }

        Builder.Append("]}");
        return Builder.ToString();
    }

    private static void Main(string[] args)
    {
        var watch = args.Any(arg => arg.Equals("--watch", StringComparison.OrdinalIgnoreCase));
        var parentArgument = args.FirstOrDefault(arg => arg.StartsWith("--parent=", StringComparison.OrdinalIgnoreCase));
        int parentPid = 0;
        if (parentArgument != null)
        {
            int.TryParse(parentArgument.Substring("--parent=".Length), out parentPid);
        }

        try
        {
            Process.GetCurrentProcess().PriorityClass = ProcessPriorityClass.BelowNormal;
        }
        catch
        {
            // Priority is an optimization, not a requirement.
        }

        try
        {
            Console.OutputEncoding = new UTF8Encoding(false);
        }
        catch
        {
            // Keep the default console encoding if UTF-8 is unavailable.
        }

        try
        {
            _computer = new Computer { IsCpuEnabled = true, IsGpuEnabled = true };
            _computer.Open();
            Initialize();

            var lastParentCheck = DateTime.UtcNow;
            do
            {
                Console.WriteLine(ReadSample());
                Console.Out.Flush();
                if (!watch) break;
                Thread.Sleep(1000);

                if (parentPid > 0 && (DateTime.UtcNow - lastParentCheck).TotalSeconds >= 5)
                {
                    lastParentCheck = DateTime.UtcNow;
                    try
                    {
                        Process.GetProcessById(parentPid);
                    }
                    catch
                    {
                        break;
                    }
                }
            } while (true);
        }
        catch (Exception error)
        {
            Console.WriteLine("{\"error\":\"" + Json(error.GetType().Name) + "\"}");
        }
        finally
        {
            _gameZone?.Dispose();
            if (_nvmlReady)
            {
                try
                {
                    nvmlShutdown();
                }
                catch
                {
                    // The driver may already be unloading.
                }
            }
            if (_computer != null)
            {
                try
                {
                    _computer.Close();
                }
                catch
                {
                    // Ignore cleanup failures.
                }
            }
        }
    }
}
