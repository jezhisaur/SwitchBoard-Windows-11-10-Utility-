using System;

// Reevaluate candidates each sample. A sensor may exist before it has a value.
internal struct CpuReadings
{
    private float? package, die, peakCore, averageClock, effectiveClock;
    private float coreSum, effectiveSum;
    private int coreCount, effectiveCount;
    public float? Temperature { get { return package ?? die ?? peakCore; } }
    public float? CoreClock { get { return coreCount > 0 ? coreSum / coreCount : (float?)null; } }
    public float? DirectClock { get { return averageClock ?? CoreClock; } }
    public float? EffectiveClock
    {
        get { return effectiveClock ?? (effectiveCount > 0 ? effectiveSum / effectiveCount : (float?)null); }
    }
    public float? Clock { get { return DirectClock ?? EffectiveClock; } }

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
            Has(name, "memory") || Has(name, "fabric") || Has(name, "limit") || Has(name, "base") ||
            Has(name, "nominal") || Has(name, "maximum") || Has(name, "minimum")) return;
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
}
