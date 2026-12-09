'use client';

import {
  ArcElement,
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  Tooltip,
} from 'chart.js';
import { Bar, Doughnut } from 'react-chartjs-2';
import { useAppTheme } from './AppShell';

ChartJS.register(CategoryScale, LinearScale, BarElement, ArcElement, Tooltip, Legend);

function EmptyChart({ message }) {
  return (
    <div
      style={{
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: 'var(--text-muted)',
        fontSize: '0.88rem',
        textAlign: 'center',
        padding: '1rem',
      }}
    >
      {message}
    </div>
  );
}

export default function DashboardCharts({ chartData, onSelectStatus }) {
  const { theme } = useAppTheme();
  const isDark = theme === 'dark';

  const textColor = isDark ? '#94a3b8' : '#475569';
  const gridColor = isDark ? 'rgba(148, 163, 184, 0.12)' : 'rgba(15, 23, 42, 0.07)';

  const healthCounts = chartData?.projectHealth?.counts || [];
  const hasHealth = healthCounts.some((c) => c > 0);

  const deadlineCounts = chartData?.deadlineTasks?.counts || [];
  const hasDeadlines = deadlineCounts.some((c) => c > 0);

  const approvalCounts = chartData?.pendingApprovals?.counts || [];
  const hasApprovals = approvalCounts.some((c) => c > 0);

  const workloadLabels = chartData?.teamWorkload?.labels || [];
  const hasWorkload = workloadLabels.length > 0;

  return (
    <section className="charts-grid" aria-label="Project Management Analytics">
      {/* Chart 1: Project Health Overview */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Project Health Overview</h2>
            <p className="card-subtitle">Calculated from deadlines, overdue tasks, blockers &amp; approvals</p>
          </div>
          <span className="badge badge-neutral">Doughnut</span>
        </div>
        <div className="card-body">
          <div className="chart-container">
            {hasHealth ? (
              <Doughnut
                data={{
                  labels: chartData.projectHealth.labels,
                  datasets: [
                    {
                      data: healthCounts,
                      backgroundColor: ['#16a34a', '#f59e0b', '#ef4444', '#94a3b8', '#2563eb'],
                      borderWidth: 0,
                    },
                  ],
                }}
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  cutout: '62%',
                  onClick: (_, elements) => {
                    if (elements.length > 0 && onSelectStatus) {
                      const label = chartData.projectHealth.labels[elements[0].index];
                      if (label === 'Completed') onSelectStatus('Completed');
                      else if (label === 'On Hold') onSelectStatus('On Hold');
                    }
                  },
                  plugins: {
                    legend: {
                      position: 'bottom',
                      labels: { color: textColor, boxWidth: 12, padding: 12 },
                    },
                  },
                }}
              />
            ) : (
              <EmptyChart message="No project health data matches the current filters." />
            )}
          </div>
        </div>
      </div>

      {/* Chart 2: Deadline & Task Management */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Deadline &amp; Task Management</h2>
            <p className="card-subtitle">Open tasks grouped by urgency window</p>
          </div>
          <span className="badge badge-neutral">Bar Chart</span>
        </div>
        <div className="card-body">
          <div className="chart-container">
            {hasDeadlines ? (
              <Bar
                data={{
                  labels: chartData.deadlineTasks.labels,
                  datasets: [
                    {
                      label: 'Tasks',
                      data: deadlineCounts,
                      backgroundColor: ['#ef4444', '#f59e0b', '#fb923c', '#2563eb', '#0891b2'],
                      borderRadius: 6,
                    },
                  ],
                }}
                options={{
                  responsive: true,
                  maintainAspectRatio: false,
                  plugins: { legend: { display: false } },
                  scales: {
                    x: { ticks: { color: textColor }, grid: { display: false } },
                    y: { beginAtZero: true, ticks: { color: textColor, precision: 0 }, grid: { color: gridColor } },
                  },
                }}
              />
            ) : (
              <EmptyChart message="No open tasks with deadlines found." />
            )}
          </div>
        </div>
      </div>

      {/* Chart 3: Pending Client Approvals & Dependencies */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Pending Client Approvals &amp; Dependencies</h2>
            <p className="card-subtitle">Tasks &amp; client emails awaiting external input</p>
          </div>
          <span className="badge badge-neutral">Horizontal Bar</span>
        </div>
        <div className="card-body">
          <div className="chart-container">
            {hasApprovals ? (
              <Bar
                data={{
                  labels: chartData.pendingApprovals.labels,
                  datasets: [
                    {
                      label: 'Pending Items',
                      data: approvalCounts,
                      backgroundColor: '#f59e0b',
                      borderRadius: 6,
                    },
                  ],
                }}
                options={{
                  indexAxis: 'y',
                  responsive: true,
                  maintainAspectRatio: false,
                  plugins: { legend: { display: false } },
                  scales: {
                    x: { beginAtZero: true, ticks: { color: textColor, precision: 0 }, grid: { color: gridColor } },
                    y: { ticks: { color: textColor }, grid: { display: false } },
                  },
                }}
              />
            ) : (
              <EmptyChart message="No pending client approvals or dependencies." />
            )}
          </div>
        </div>
      </div>

      {/* Chart 4: Team Workload & Resource Utilization */}
      <div className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Team Workload &amp; Resource Utilization</h2>
            <p className="card-subtitle">Task distribution &amp; overdue load per team member</p>
          </div>
          <span className="badge badge-neutral">Stacked Bar</span>
        </div>
        <div className="card-body">
          <div className="chart-container">
            {hasWorkload ? (
              <Bar
                data={{
                  labels: workloadLabels,
                  datasets: [
                    { label: 'Completed', data: chartData.teamWorkload.completed, backgroundColor: '#16a34a' },
                    { label: 'In Progress', data: chartData.teamWorkload.inProgress, backgroundColor: '#2563eb' },
                    { label: 'Pending', data: chartData.teamWorkload.pending, backgroundColor: '#94a3b8' },
                    { label: 'Overdue', data: chartData.teamWorkload.overdue, backgroundColor: '#ef4444' },
                  ],
                }}
                options={{
                  indexAxis: 'y',
                  responsive: true,
                  maintainAspectRatio: false,
                  plugins: {
                    legend: { position: 'bottom', labels: { color: textColor, boxWidth: 12 } },
                  },
                  scales: {
                    x: { stacked: true, beginAtZero: true, ticks: { color: textColor, precision: 0 }, grid: { color: gridColor } },
                    y: { stacked: true, ticks: { color: textColor }, grid: { display: false } },
                  },
                }}
              />
            ) : (
              <EmptyChart message="No assigned tasks found for team workload." />
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
