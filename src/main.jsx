import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.jsx';
import AuthGate from './components/AuthGate.jsx';

createRoot(document.getElementById('root')).render(
  <AuthGate>
    <App />
  </AuthGate>,
);
