import { BrowserRouter } from 'react-router-dom';
import { Navbar } from './components/layout/Navbar';
import { ServerWakeNotice } from './components/ui/ServerWakeNotice';
import { AppRoutes } from './routes/AppRoutes';

export default function App() {
  return (
    <BrowserRouter>
      <ServerWakeNotice />
      <Navbar />
      <AppRoutes />
    </BrowserRouter>
  );
}
