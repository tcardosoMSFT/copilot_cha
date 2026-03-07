import { useState } from 'react';
import { useConfigStore } from '../store/configStore';
import { CheckCircle, XCircle, Eye, EyeOff } from 'lucide-react';

export function ConfigScreen() {
  const {
    githubOrg,
    githubPat,
    adoPat,
    migrationMethod,
    setGithubOrg,
    setGithubPat,
    setAdoPat,
    setMigrationMethod,
    isConfigured,
  } = useConfigStore();

  const [showGithubPat, setShowGithubPat] = useState(false);
  const [showAdoPat, setShowAdoPat] = useState(false);
  const [saved, setSaved] = useState(false);

  const handleSave = () => {
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="max-w-2xl mx-auto">
      <div className="bg-white shadow-sm rounded-lg p-6 space-y-6">
        <div>
          <h2 className="text-xl font-semibold text-gray-900 mb-2">
            Configuration
          </h2>
          <p className="text-sm text-gray-600">
            Configure your GitHub and Azure DevOps credentials to enable migrations.
          </p>
        </div>

        {/* GitHub Organization */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            GitHub Organization
          </label>
          <input
            type="text"
            value={githubOrg}
            onChange={(e) => setGithubOrg(e.target.value)}
            placeholder="myorg"
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <p className="mt-1 text-xs text-gray-500">
            The target GitHub organization for migrations
          </p>
        </div>

        {/* GitHub PAT */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            GitHub Personal Access Token
          </label>
          <div className="relative">
            <input
              type={showGithubPat ? 'text' : 'password'}
              value={githubPat}
              onChange={(e) => setGithubPat(e.target.value)}
              placeholder="ghp_xxxxxxxxxxxx"
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 pr-10"
            />
            <button
              type="button"
              onClick={() => setShowGithubPat(!showGithubPat)}
              className="absolute right-2 top-2 text-gray-400 hover:text-gray-600"
            >
              {showGithubPat ? <EyeOff size={20} /> : <Eye size={20} />}
            </button>
          </div>
          <p className="mt-1 text-xs text-gray-500">
            Required scopes: <code className="bg-gray-100 px-1 rounded">admin:org</code>,{' '}
            <code className="bg-gray-100 px-1 rounded">repo</code>,{' '}
            <code className="bg-gray-100 px-1 rounded">workflow</code>
          </p>
        </div>

        {/* ADO PAT */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Azure DevOps Personal Access Token
          </label>
          <div className="relative">
            <input
              type={showAdoPat ? 'text' : 'password'}
              value={adoPat}
              onChange={(e) => setAdoPat(e.target.value)}
              placeholder="xxxxxxxxxxxx"
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 pr-10"
            />
            <button
              type="button"
              onClick={() => setShowAdoPat(!showAdoPat)}
              className="absolute right-2 top-2 text-gray-400 hover:text-gray-600"
            >
              {showAdoPat ? <EyeOff size={20} /> : <Eye size={20} />}
            </button>
          </div>
          <p className="mt-1 text-xs text-gray-500">
            Required scopes: Code (Read), Identity (Read), Project and Team (Read)
          </p>
        </div>

        {/* Migration Method */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Migration Method
          </label>
          <div className="space-y-2">
            <label className="flex items-center space-x-3 p-3 border border-gray-200 rounded-md cursor-pointer hover:bg-gray-50">
              <input
                type="radio"
                value="graphql"
                checked={migrationMethod === 'graphql'}
                onChange={(e) => setMigrationMethod(e.target.value)}
                className="text-blue-600"
              />
              <div>
                <div className="font-medium text-sm">⚡ GraphQL Direct</div>
                <div className="text-xs text-gray-500">
                  Migrate via GitHub Enterprise Importer API (requires Org Owner role)
                </div>
              </div>
            </label>
            <label className="flex items-center space-x-3 p-3 border border-gray-200 rounded-md cursor-pointer hover:bg-gray-50">
              <input
                type="radio"
                value="cli"
                checked={migrationMethod === 'cli'}
                onChange={(e) => setMigrationMethod(e.target.value)}
                className="text-blue-600"
              />
              <div>
                <div className="font-medium text-sm">🖥️ CLI Command</div>
                <div className="text-xs text-gray-500">
                  Generate gh ado2gh command for manual execution
                </div>
              </div>
            </label>
          </div>
        </div>

        {/* Save Button */}
        <div className="flex items-center justify-between pt-4 border-t">
          <div className="flex items-center space-x-2">
            {isConfigured() && (
              <>
                <CheckCircle size={20} className="text-green-500" />
                <span className="text-sm text-green-600">Configuration valid</span>
              </>
            )}
            {!isConfigured() && (
              <>
                <XCircle size={20} className="text-orange-500" />
                <span className="text-sm text-orange-600">
                  Missing required fields
                </span>
              </>
            )}
          </div>
          <button
            onClick={handleSave}
            className={`px-6 py-2 rounded-md font-medium transition-colors ${
              saved
                ? 'bg-green-500 text-white'
                : 'bg-blue-600 text-white hover:bg-blue-700'
            }`}
          >
            {saved ? '✓ Saved' : 'Save Settings'}
          </button>
        </div>
      </div>

      {/* Info Box */}
      <div className="mt-6 bg-blue-50 border border-blue-200 rounded-lg p-4">
        <h3 className="font-medium text-blue-900 mb-2">🔐 Security Note</h3>
        <p className="text-sm text-blue-800">
          Your credentials are stored locally and encrypted using OS-level keychains
          (Windows DPAPI, macOS Keychain, or Linux libsecret). They are never sent
          to any external services except GitHub and Azure DevOps APIs.
        </p>
      </div>
    </div>
  );
}
