import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ConfigScreen } from './components/ConfigScreen';
import { MigrationDashboard } from './components/MigrationDashboard';
import { AssessmentView } from './components/AssessmentView';
import { ActivityLog } from './components/ActivityLog';
import { useConfigStore } from './store/configStore';

const queryClient = new QueryClient();

function App() {
  const [activeTab, setActiveTab] = useState('config');
  const { isConfigured } = useConfigStore();

  // Force config screen if not configured
  const currentTab = isConfigured() ? activeTab : 'config';

  return (
    <QueryClientProvider client={queryClient}>
      <div className="min-h-screen bg-gray-50">
        {/* Header */}
        <header className="bg-white border-b border-gray-200 shadow-sm">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex justify-between items-center py-4">
              <h1 className="text-2xl font-bold text-gray-900">
                🚀 Move ADO repo to GitHub
              </h1>
              <div className="flex items-center space-x-2">
                <span className="text-sm text-gray-500">v1.0.0</span>
              </div>
            </div>
          </div>
        </header>

        {/* Navigation Tabs */}
        <nav className="bg-white border-b border-gray-200">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex space-x-8">
              <TabButton
                active={currentTab === 'config'}
                onClick={() => setActiveTab('config')}
                disabled={!isConfigured() && currentTab !== 'config'}
              >
                ⚙️ Configuration
              </TabButton>
              <TabButton
                active={currentTab === 'migrations'}
                onClick={() => setActiveTab('migrations')}
                disabled={!isConfigured()}
              >
                📦 Move Repo
              </TabButton>
              <TabButton
                active={currentTab === 'assessments'}
                onClick={() => setActiveTab('assessments')}
                disabled={!isConfigured()}
              >
                📊 Assessments
              </TabButton>
              <TabButton
                active={currentTab === 'logs'}
                onClick={() => setActiveTab('logs')}
                disabled={!isConfigured()}
              >
                📝 Activity
              </TabButton>
            </div>
          </div>
        </nav>

        {/* Main Content */}
        <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          {currentTab === 'config' && <ConfigScreen />}
          {currentTab === 'migrations' && <MigrationDashboard />}
          {currentTab === 'assessments' && <AssessmentView />}
          {currentTab === 'logs' && <ActivityLog />}
        </main>
      </div>
    </QueryClientProvider>
  );
}

function TabButton({ children, active, onClick, disabled }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`
        py-4 px-1 border-b-2 font-medium text-sm transition-colors
        ${active 
          ? 'border-blue-500 text-blue-600' 
          : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
        }
        ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}
      `}
    >
      {children}
    </button>
  );
}

export default App;
