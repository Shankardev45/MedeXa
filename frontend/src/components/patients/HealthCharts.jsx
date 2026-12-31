import { useState, useEffect } from "react";
import { vitalsApi } from "../../api";
import { MiniChart } from "../common/MiniChart";



export function HealthCharts({ patientData }) {
  const [realVitals, setRealVitals] = useState([]);

  useEffect(() => {
    async function load() {
      try {
        const pId = patientData?.id;
        const data = await vitalsApi.getAll(pId ? { patient: pId } : {});
        if (Array.isArray(data) && data.length > 0) setRealVitals(data);
      } catch (e) { 
        console.error("Vitals load error", e); 
      }
    }
    load();
  }, [patientData]);

  // Process data for charts
  const sorted = Array.isArray(realVitals) ? [...realVitals].sort((a, b) => new Date(a.date) - new Date(b.date)) : [];
  function chart(field, color, unit, title) {
    const rows = sorted.filter(row => row[field] != null);
    if (!rows.length) return <p>{title} · No readings yet</p>;
    return <MiniChart data={rows.map(row => row[field])} labels={rows.map(row => new Date(row.date).toLocaleDateString())} color={color} unit={unit} title={title} />;
  }
  return (
    <div className="card fade-up">
      <div className="section-title mb-20">📈 Health Trends</div>
      <div className="grid-2" style={{ gap: 28 }}>
        {chart("blood_sugar","var(--amber)","mg/dL","Blood Glucose")}
        {chart("systolic","var(--rose)","mmHg","Systolic BP")}
        {chart("weight","var(--indigo)","kg","Body Weight")}
        {chart("heart_rate","var(--teal)","bpm","Heart Rate")}
      </div>
    </div>
  );
}
