import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useConfigStore } from '../store/configStore';
import { apiClient } from '../utils/api-client';
import { Loader2, PlayCircle, CheckCircle2, XCircle, Clock } from 'lucide-react';

export function MigrationDashboard() {
  const { githubOrg, githubPat, adoPat, migrationMethod } = useConfigStore();
  const [newMigration, setNewMigration] = useState({
    adoOrg: '',
    adoProject: '',
    adoRepo: '',
  });

  const queryClient = useQueryClient();

  // Fetch all migrations
  const { data: migrationsData, isLoading } = useQuery({
    queryKey: ['migrations'],
    queryFn: () => apiClient.get('/api/migrations'),
    refetchInterval: 3000, // Poll every 3 seconds
  });

  // Start migration mutation
  const startMigration = useMutation({
    mutationFn: (params) => apiClient.post('/api/migrations', params),
    onSuccess: () => {
      queryClient.invalidateQueries(['migrations']);
      setNewMigration({ adoOrg: '', adoProject: '', adoRepo: '' });
    },
  });

  const handleStart = () => {
    startMigration.mutate({
      method: migrationMethod,
      ...newMigration,
      githubOrg,
      githubPat,
      adoPat,
    });
  };

  const migrations = migrationsData?.jobs || [];

  return (
    <div className="space-y-6">
      {/* New Migration Form */}
      <div className="bg-white shadow-sm rounded-lg p-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">
          Start New Migration
        </h2>
        <div className="grid grid-cols-3 gap-4 mb-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              ADO Organization
            </label>
            <input
              type="text"
              value={newMigration.adoOrg}
              onChange={(e) =>
                setNewMigration({ ...newMigration, adoOrg: e.target.value })
              }
              placeholder="myorg"
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              ADO Project
            </label>
            <input
              type="text"
              value={newMigration.adoProject}
              onChange={(e) =>
                setNewMigration({ ...newMigration, adoProject: e.target.value })
              }
              placeholder="myproject"
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Repository Name
            </label>
            <input
              type="text"
              value={newMigration.adoRepo}
              onChange={(e) =>
                setNewMigration({ ...newMigration, adoRepo: e.target.value })
              }
              placeholder="myrepo"
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>
        <div className="flex items-center justify-between">
          <div className="text-sm text-gray-600">
            Method: <span className="font-medium">{migrationMethod === 'graphql' ? '⚡ GraphQL' : '🖥️ CLI'}</span>
            {' → '}
            Target: <span className="font-medium">{githubOrg || '(not set)'}</span>
          </div>
          <button
            onClick={handleStart}
            disabled={!newMigration.adoOrg || !newMigration.adoProject || !newMigration.adoRepo}
            className="flex items-center space-x-2 px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            <PlayCircle size={20} />
            <span>Start Migration</span>
          </button>
        </div>
      </div>

      {/* Migrations List */}
      <div className="bg-white shadow-sm rounded-lg p-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">
          Recent Migrations
        </h2>
        {isLoading && (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="animate-spin text-blue-500" size={32} />
          </div>
        )}
        {!isLoading && migrations.length === 0 && (
          <div className="text-center py-8 text-gray-500">
            No migrations yet. Start one above!
          </div>
        )}
        {!isLoading && migrations.length > 0 && (
          <div className="space-y-3">
            {migrations.map((job) => (
              <MigrationCard key={job.id} job={job} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function MigrationCard({ job }) {
  const statusIcon = {
    pending: <Clock className="text-gray-400" size={20} />,
    running: <Loader2 className="animate-spin text-blue-500" size={20} />,
    success: <CheckCircle2 className="text-green-500" size={20} />,
    error: <XCircle className="text-red-500" size={20} />,
  }[job.status] || <Clock className="text-gray-400" size={20} />;

  return (
    <div className="border border-gray-200 rounded-lg p-4 hover:shadow-md transition-shadow">
      <div className="flex items-start justify-between">
        <div className="flex items-start space-x-3">
          {statusIcon}
          <div>
            <div className="font-medium text-gray-900">
              {job.adoOrg}/{job.adoProject}/{job.adoRepo}
            </div>
            <div className="text-sm text-gray-500">
              → {job.githubOrg} · {job.method === 'graphql' ? '⚡ GraphQL' : '🖥️ CLI'}
            </div>
            {job.stage && (
              <div className="text-xs text-gray-400 mt-1">
                Stage: {job.stage}
              </div>
            )}
          </div>
        </div>
        <div className="text-right">
          <div className="text-xs text-gray-500">
            {new Date(job.createdAt).toLocaleString()}
          </div>
          {job.repoUrl && (
            <a
              href={job.repoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-blue-600 hover:underline"
            >
              View Repo →
            </a>
          )}
        </div>
      </div>
      {job.error && (
        <div className="mt-2 text-sm text-red-600 bg-red-50 p-2 rounded">
          {job.error}
        </div>
      )}
      {job.command && (
        <div className="mt-2 text-xs bg-gray-50 p-2 rounded font-mono overflow-x-auto">
          {job.command}
        </div>
      )}
    </div>
  );
}
