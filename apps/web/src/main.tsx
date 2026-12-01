import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { AuthProvider, RequireAuth } from './lib/auth';
import { Dashboard } from './pages/Dashboard';
import { Join } from './pages/Join';
import { Login } from './pages/Login';
import { Problems } from './pages/Problems';
import { Report } from './pages/Report';
import { Room } from './pages/Room';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/j/:token" element={<Join />} />
          <Route path="/room/:id" element={<Room />} />
          <Route path="/app" element={<RequireAuth><Dashboard /></RequireAuth>} />
          <Route path="/app/problems" element={<RequireAuth><Problems /></RequireAuth>} />
          <Route path="/app/sessions/:id/report" element={<RequireAuth><Report /></RequireAuth>} />
          <Route path="*" element={<Navigate to="/app" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
