using System;

// One adapter, one sample. Driver sensors take priority regardless of enumeration order.
internal struct GpuReadings
{
    public float? Temperature, CoreClock, MemoryClock, SharedUsed, SharedLimit;
    private float? _coreLoad, _engineLoad, _used, _allocated, _total, _dedicatedUsed, _dedicatedTotal;

    public float? Load { get { return _coreLoad ?? _engineLoad; } }
    public float? MemoryUsed { get { return _used ?? _allocated ?? _dedicatedUsed; } }
    public float? MemoryTotal { get { return _total ?? _dedicatedTotal; } }

    public void AddTemperature(string name, float value)
    {
        // Memory, VRM and hot spot temperatures are not core temperatures.
        if (name == "GPU Core" && value > 0 && value <= 150) Temperature = value;
    }

    public void AddClock(string name, float value)
    {
        if (!(value > 0 && value < 100000)) return;
        if (name == "GPU Core") CoreClock = value;
        if (name == "GPU Memory") MemoryClock = value;
    }

    public void AddLoad(string name, float value)
    {
        if (!(value >= 0 && value <= 100)) return;
        if (name == "GPU Core") _coreLoad = value;
        // Engines run concurrently. Use the busiest when no overall reading exists.
        else if (name == "GPU Render/Compute" || name == "GPU Media" ||
                 name.StartsWith("D3D ", StringComparison.Ordinal))
            _engineLoad = Math.Max(_engineLoad ?? 0, value);
    }

    public void AddMemory(string name, float value)
    {
        if (!(value >= 0 && value < float.MaxValue)) return;
        switch (name)
        {
            case "GPU Memory Used": _used = value; break;
            case "GPU Memory Allocated": _allocated = value; break;
            case "GPU Memory Total": if (value > 0) _total = value; break;
            case "D3D Dedicated Memory Used": _dedicatedUsed = value; break;
            case "D3D Dedicated Memory Total": if (value > 0) _dedicatedTotal = value; break;
            case "D3D Shared Memory Used": SharedUsed = value; break;
            case "D3D Shared Memory Total": if (value > 0) SharedLimit = value; break;
        }
    }
}
