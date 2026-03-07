import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../utils/api-client';
import { Loader2 } from 'lucide-react';

export function ActivityLog() {
  const { data: jobsData, isLoading } = useQuery({
    queryKey: ['jobs'],
    queryFn: () => apiClient.get('/api/status/jobs'),
    refetchInterval: 3000,
  });

  const jobs = jobsData?.jobs || [];

  return (
    <div className="bg-white shadow-sm rounded-lg p-6">
      <h2 className="text-lg font-semibold text-gray-900 mb-4">Activity Log</h2>
      
      {isLoading && (
        <div className="flex items-center justify-center py-8">
          <Loader2 className="animate-spin text-blue-500" size={32} />
        </div>
      )}

      {!isLoading && jobs.length === 0 && (
        <div className="text-center py-8 text-gray-500">
          No activity yet.
        </div>
      )}

      {!isLoading && jobs.length > 0 && (
        <div className="space-y-4">
          {jobs.map((job) => (
            <JobLogCard key={job.id} job={job} />
          ))}
        </div>
      )}
    </div>
  );
}

function JobLogCard({ job }) {
  const typeEmoji = job.type === 'migration' ? '📦' : '📊';
  const statusColor = {
    pending: 'bg-gray-100 text-gray-800',
    running: 'bg-blue-100 text-blue-800',
    success: 'bg-green-100 text-green-800',
    error: 'bg-red-100 text-red-800',
  }[job.status] || 'bg-gray-100 text-gray-800';

  return (
    <div className="border border-gray-200 rounded-lg overflow-hidden">
      {/* Header */}
      <div className="bg-gray-50 px-4 py-3 flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <span className="text-2xl">{typeEmoji}</span>
          <div>
            <div className="font-medium text-gray-900">
              {job.type === 'migration' ? 'Migration' : 'Assessment'}: {job.id}
            </div>
            <div className="text-xs text-gray-500">
              {new Date(job.createdAt).toLocaleString()}
            </div>
          </div>
        </div>
        <span className={`px-3 py-1 rounded-full text-xs font-medium ${statusColor}`}>
          {job.status}
        </span>
      </div>

      {/* Logs */}
      {job.logs && job.logs.length > 0 && (
        <div className="px-4 py-3 max-h-64 overflow-y-auto bg-gray-900 text-gray-100 font-mono text-xs">
          {job.logs.map((log, idx) => (
            <div key={idx} className="flex items-start space-x-2 py-1">
              <span className="text-gray-500 flex-shrink-0">
                {new Date(log.timestamp).toLocaleTimeString()}
              </span>
              <span className={getLevelColor(log.level)}>{log.level}</span>
              <span className="flex-1">{log.message}</span>
            </div>
          ))}
        </div>
      )}

      {/* Details */}
      <div className="px-4 py-3 text-sm space-y-1">
        {job.type === 'migration' && (
          <>
            <div>
              <span className="text-gray-600">Source:</span>{' '}
              <span className="font-medium">{job.adoOrg}/{job.adoProject}/{job.adoRepo}</span>
            </div>
            <div>
              <span className="text-gray-600">Target:</span>{' '}
              <span className="font-medium">{job.githubOrg}</span>
            </div>
            <div>
              <span className="text-gray-600">Method:</span>{' '}
              <span className="font-medium">{job.method}</span>
            </div>
          </>
        )}
        {job.type === 'assessment' && (
          <>
            <div>
              <span className="text-gray-600">Target:</span>{' '}
              <span className="font-medium">{job.targetOwner}/{job.targetRepo}</span>
            </div>
            <div>
              <span className="text-gray-600">Reference:</span>{' '}
              <span className="font-medium">{job.referenceRepo}</span>
            </div>
          </>
        )}
        {job.stage && (
          <div>
            <span className="text-gray-600">Stage:</span>{' '}
            <span className="font-medium">{job.stage}</span>
          </div>
        )}
      </div>
    </div>
  );
}

function getLevelColor(level) {
  const colors = {
    info: 'text-blue-400',
    warn: 'text-yellow-400',
    error: 'text-red-400',
    success: 'text-green-400',
  };
  return colors[level] || 'text-gray-400';
}
