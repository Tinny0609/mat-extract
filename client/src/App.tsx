import { useState, useEffect, useCallback } from 'react';
import { Spin } from 'antd';
import { AppLayout } from './components/Layout';
import { Login } from './pages/Login';
import { TaskList } from './pages/TaskList';
import { TaskCreate } from './pages/TaskCreate';
import { TaskDetail } from './pages/TaskDetail';
import { TestStandardDetail } from './pages/TestStandardDetail';
import { PromptManager } from './pages/PromptManager';
import { FieldManager } from './pages/FieldManager';
import { FieldMappingViewer } from './pages/FieldMappingViewer';
import { ModelManager } from './pages/ModelManager';
import { DataExport } from './pages/DataExport';
import { KnowledgeBase } from './pages/KnowledgeBase';
import { Users } from './pages/Users';
import { apiMe, apiLogout, type AuthUser } from './api/auth';

function getCurrentPage(user: AuthUser) {
  const hash = window.location.hash.slice(1);

  if (hash.startsWith('/test-standard/')) {
    return <TestStandardDetail />;
  }

  if (hash.startsWith('/task/')) {
    return <TaskDetail />;
  }

  switch (hash) {
    case '/create':
      return <TaskCreate />;
    case '/knowledge':
      return <KnowledgeBase />;
    case '/prompts':
      return <PromptManager />;
    case '/fields':
      return <FieldManager />;
    case '/field-mappings':
      return <FieldMappingViewer />;
    case '/models':
      return <ModelManager />;
    case '/export':
      return <DataExport />;
    case '/users':
      return user.role === 'admin' ? <Users currentUser={user} /> : <TaskList />;
    case '/tasks':
    default:
      return <TaskList />;
  }
}

function App() {
  const [, forceUpdate] = useState(0);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [checking, setChecking] = useState(true);

  // 启动时校验会话
  useEffect(() => {
    apiMe()
      .then(res => setUser(res.user))
      .catch(() => setUser(null))
      .finally(() => setChecking(false));
  }, []);

  useEffect(() => {
    const handleHashChange = () => forceUpdate(n => n + 1);
    const handleAuthRequired = () => setUser(null);
    window.addEventListener('hashchange', handleHashChange);
    window.addEventListener('mx:auth-required', handleAuthRequired);
    return () => {
      window.removeEventListener('hashchange', handleHashChange);
      window.removeEventListener('mx:auth-required', handleAuthRequired);
    };
  }, []);

  const handleLogout = useCallback(async () => {
    await apiLogout();
    setUser(null);
    window.location.hash = '';
  }, []);

  if (checking) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Spin size="large" tip="正在校验登录状态" />
      </div>
    );
  }

  if (!user) {
    return <Login onSuccess={setUser} />;
  }

  return (
    <AppLayout user={user} onLogout={handleLogout}>
      {getCurrentPage(user)}
    </AppLayout>
  );
}

export default App;
