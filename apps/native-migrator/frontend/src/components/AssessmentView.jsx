import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useConfigStore } from '../store/configStore';
import { apiClient } from '../utils/api-client';
import { Loader2, PlayCircle, CheckCircle2, XCircle, ExternalLink } from 'lucide-react';

export function AssessmentView() {
  const { githubPat } = useConfigStore();
  const [newAssessment, setNewAssessment] = useState({
    targetOwner: '',
    targetRepo: '',
    maxIssues: 5,
    createIssues: true,
  });

  const queryClient = useQueryClient();

  // Fetch all assessments
  const { data: assessmentsData, isLoading } = useQuery({
    queryKey: ['assessments'],
    queryFn: () => apiClient.get('/api/assessments'),
    refetchInterval: 3000,
  });

  // Start assessment mutation
  const startAssessment = useMutation({
    mutationFn: (params) => apiClient.post('/api/assessments', params),
    onSuccess: () => {
      queryClient.invalidateQueries(['assessments']);
      setNewAssessment({ targetOwner: '', targetRepo: '', maxIssues: 5, createIssues: true });
    },
  });

  const handleStart = () => {
    startAssessment.mutate({
      ...newAssessment,
      githubPat,
      referenceRepo: 'DevExpGbb/GitHubAssessment',
    });
  };

  const assessments = assessmentsData?.jobs || [];

  return (
    <div className="space-y-6">
      {/* New Assessment Form */}
      <div className="bg-white shadow-sm rounded-lg p-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">
          Start New Assessment
        </h2>
        <div className="grid grid-cols-2 gap-4 mb-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Organization or Repository Owner
            </label>
            <input
              type="text"
              value={newAssessment.targetOwner}
              onChange={(e) =>
                setNewAssessment({ ...newAssessment, targetOwner: e.target.value })
              }
              placeholder="myorg"
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Repository Name
            </label>
            <input
              type="text"
              value={newAssessment.targetRepo}
              onChange={(e) =>
                setNewAssessment({ ...newAssessment, targetRepo: e.target.value })
              }
              placeholder="myrepo"
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>
        <div className="flex items-center space-x-6 mb-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Max Issues
            </label>
            <input
              type="number"
              min="1"
              max="10"
              value={newAssessment.maxIssues}
              onChange={(e) =>
                setNewAssessment({ ...newAssessment, maxIssues: parseInt(e.target.value) })
              }
              className="w-20 px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <label className="flex items-center space-x-2 cursor-pointer">
            <input
              type="checkbox"
              checked={newAssessment.createIssues}
              onChange={(e) =>
                setNewAssessment({ ...newAssessment, createIssues: e.target.checked })
              }
              className="rounded text-blue-600"
            />
            <span className="text-sm font-medium text-gray-700">
              Create GitHub Issues
            </span>
          </label>
        </div>
        <div className="flex items-center justify-between">
          <div className="text-sm text-gray-600">
            Reference: <span className="font-medium">DevExpGbb/GitHubAssessment</span>
          </div>
          <button
            onClick={handleStart}
            disabled={!newAssessment.targetOwner || !newAssessment.targetRepo || !githubPat || startAssessment.isPending}
            className="flex items-center space-x-2 px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {startAssessment.isPending ? <Loader2 className="animate-spin" size={20} /> : <PlayCircle size={20} />}
            <span>{startAssessment.isPending ? 'Starting...' : 'Start Assessment'}</span>
          </button>
        </div>
        {startAssessment.error && (
          <div className="mt-3 text-sm text-red-600 bg-red-50 border border-red-200 p-3 rounded">
            Error: {startAssessment.error.message}
          </div>
        )}
      </div>

      {/* Assessments List */}
      <div className="bg-white shadow-sm rounded-lg p-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">
          Recent Assessments
        </h2>
        {isLoading && (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="animate-spin text-blue-500" size={32} />
          </div>
        )}
        {!isLoading && assessments.length === 0 && (
          <div className="text-center py-8 text-gray-500">
            No assessments yet. Start one above!
          </div>
        )}
        {!isLoading && assessments.length > 0 && (
          <div className="space-y-3">
            {assessments.map((job) => (
              <AssessmentCard key={job.id} job={job} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function AssessmentCard({ job }) {
  const statusIcon = {
    pending: <Loader2 className="animate-spin text-gray-400" size={20} />,
    running: <Loader2 className="animate-spin text-blue-500" size={20} />,
    success: <CheckCircle2 className="text-green-500" size={20} />,
    error: <XCircle className="text-red-500" size={20} />,
  }[job.status] || <Loader2 className="animate-spin text-gray-400" size={20} />;

  return (
    <div className="border border-gray-200 rounded-lg p-4 hover:shadow-md transition-shadow">
      <div className="flex items-start justify-between">
        <div className="flex items-start space-x-3">
          {statusIcon}
          <div>
            <div className="font-medium text-gray-900">
              {job.targetOwner}/{job.targetRepo}
            </div>
            <div className="text-sm text-gray-500">
              vs. {job.referenceRepo} · Max {job.maxIssues} issues
            </div>
            {job.stage && (
              <div className="text-xs text-gray-400 mt-1">
                Stage: {job.stage}
              </div>
            )}
          </div>
        </div>
        <div className="text-right text-xs text-gray-500">
          {new Date(job.createdAt).toLocaleString()}
        </div>
      </div>

      {job.assessment && (
        <div className="mt-3 text-sm text-gray-700 bg-blue-50 p-3 rounded">
          <div className="font-medium mb-1">Assessment Summary:</div>
          <div>{job.assessment.summary}</div>
          <div className="mt-2 text-xs text-gray-600">
            Found {job.assessment.issueCount} improvement areas
          </div>
        </div>
      )}

      {job.createdIssues && job.createdIssues.length > 0 && (
        <div className="mt-3 space-y-1">
          <div className="text-sm font-medium text-gray-700">Created Issues:</div>
          {job.createdIssues.map((issue) => (
            <a
              key={issue.number}
              href={issue.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center space-x-2 text-sm text-blue-600 hover:underline"
            >
              <span>#{issue.number}</span>
              {issue.title && <span>{issue.title}</span>}
              <ExternalLink size={14} />
            </a>
          ))}
        </div>
      )}

      {job.error && (
        <div className="mt-2 text-sm text-red-600 bg-red-50 p-2 rounded">
          {job.error}
        </div>
      )}
    </div>
  );
}
