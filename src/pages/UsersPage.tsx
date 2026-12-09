import React, { useCallback, useEffect, useState } from 'react';
import { KeyRound, Plus } from 'lucide-react';
import { Modal } from '../components/Modal';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiRequest } from '../services/api';
import type { AuditLogRecord, AuthUser, UserRole } from '../types';
import { formatDateTime } from '../utils/format';

export function UsersPage() {
  const { user } = useAuth();
  const toast = useToast();
  const isAdmin = user?.role === 'admin';

  const [users, setUsers] = useState<AuthUser[]>([]);
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [loading, setLoading] = useState(true);

  // Add user modal
  const [addOpen, setAddOpen] = useState(false);
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('staff');
  const [saving, setSaving] = useState(false);

  // Change own password modal
  const [pwOpen, setPwOpen] = useState(false);
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [pwSaving, setPwSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [uRes, lRes] = await Promise.all([
        apiRequest<{ users: AuthUser[] }>('/users'),
        apiRequest<{ logs: AuditLogRecord[] }>('/audit-logs?limit=40'),
      ]);
      setUsers(uRes.users || []);
      setLogs(lRes.logs || []);
    } catch (err: any) {
      toast.error(err?.message || 'Unable to load users.');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiRequest('/users', {
        method: 'POST',
        body: {
          name,
          username: username.trim() || undefined,
          email,
          phone,
          password,
          role,
        },
      });
      toast.success(`Added ${role} account for ${name}.`);
      setAddOpen(false);
      setName('');
      setUsername('');
      setEmail('');
      setPhone('');
      setPassword('');
      setRole('staff');
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to add user.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (target: AuthUser) => {
    try {
      await apiRequest(`/users/${target.id}`, {
        method: 'PUT',
        body: { isActive: !target.isActive },
      });
      toast.success(`${target.name} ${target.isActive ? 'deactivated' : 'activated'}.`);
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Could not update status.');
    }
  };

  const handleRoleChange = async (target: AuthUser, nextRole: UserRole) => {
    try {
      await apiRequest(`/users/${target.id}`, {
        method: 'PUT',
        body: { role: nextRole },
      });
      toast.success(`Updated role for ${target.name} to ${nextRole}.`);
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Could not update role.');
    }
  };

  const handleChangeOwnPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwSaving(true);
    try {
      await apiRequest('/auth/change-password', {
        method: 'POST',
        body: { currentPassword: curPw, newPassword: newPw },
      });
      toast.success('Your password has been updated.');
      setPwOpen(false);
      setCurPw('');
      setNewPw('');
    } catch (err: any) {
      toast.error(err?.message || 'Could not update password.');
    } finally {
      setPwSaving(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-semibold text-[#111110] leading-none">
            User Management
          </h1>
          <p className="mt-2 text-sm text-[#57534E]">
            Manage Admin, Manager, and Billing Staff accounts with role-based permissions and audit trail.
          </p>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setPwOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-[#E5DEC9] text-[#111110] hover:bg-[#FAF8F3]"
          >
            <KeyRound className="w-3.5 h-3.5 text-[#A67C2E]" />
            <span>Change My Password</span>
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-[#111110] text-white hover:bg-[#2A2823]"
            >
              <Plus className="w-3.5 h-3.5 text-[#D4AF5A]" />
              <span>Add Staff Member</span>
            </button>
          )}
        </div>
      </div>

      {/* Role Permissions Legend */}
      <div className="grid md:grid-cols-3 bg-white border border-[#E5DEC9] divide-y md:divide-y-0 md:divide-x divide-[#E5DEC9] text-xs">
        <div className="p-4">
          <p className="font-semibold text-[#111110]">Admin (Shop Owner)</p>
          <p className="text-[#57534E] mt-1">
            Full access: shop &amp; billing settings, user accounts, rates, inventory, bill cancellations, and demo data controls.
          </p>
        </div>
        <div className="p-4">
          <p className="font-semibold text-[#111110]">Manager</p>
          <p className="text-[#57534E] mt-1">
            Can update metal rates, manage catalogue &amp; stock adjustments, log expenses, cancel bills with reason, and view reports.
          </p>
        </div>
        <div className="p-4">
          <p className="font-semibold text-[#111110]">Billing Staff</p>
          <p className="text-[#57534E] mt-1">
            Can generate quick bills, register/edit customers, record payments, download PDFs, and send digital e-bills.
          </p>
        </div>
      </div>

      {/* Users Table */}
      <div className="bg-white border border-[#E5DEC9] overflow-x-auto">
        {loading ? (
          <div className="h-44 animate-pulse bg-[#FAF8F3]" />
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#E5DEC9] text-left text-xs text-[#78716C] bg-[#FAF8F3]">
                <th className="py-3 px-6 font-medium">Name &amp; Email</th>
                <th className="py-3 px-4 font-medium">Phone</th>
                <th className="py-3 px-4 font-medium">Role</th>
                <th className="py-3 px-4 font-medium">Status</th>
                {isAdmin && <th className="py-3 px-6 font-medium text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0EAE0] text-xs">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="py-3 px-6">
                    <div className="font-medium text-sm text-[#111110]">
                      {u.name} {u.id === user?.id ? <span className="text-xs text-[#A67C2E]">(You)</span> : ''}
                    </div>
                    <div className="text-[#78716C]">
                      {u.username ? <span className="num text-[#1C1917] font-medium">@{u.username} · </span> : ''}
                      {u.email}
                    </div>
                  </td>
                  <td className="py-3 px-4 num text-[#57534E]">{u.phone || '—'}</td>
                  <td className="py-3 px-4">
                    {isAdmin && u.id !== user?.id ? (
                      <select
                        value={u.role}
                        onChange={(e) => handleRoleChange(u, e.target.value as UserRole)}
                        className="px-2 py-1 bg-[#FAF8F3] border border-[#E5DEC9] capitalize"
                      >
                        <option value="admin">Admin</option>
                        <option value="manager">Manager</option>
                        <option value="staff">Staff</option>
                      </select>
                    ) : (
                      <span className="capitalize font-medium text-[#111110]">{u.role}</span>
                    )}
                  </td>
                  <td className="py-3 px-4">
                    <span className={u.isActive ? 'text-[#15803D] font-medium' : 'text-[#B91C1C]'}>
                      {u.isActive ? 'Active' : 'Deactivated'}
                    </span>
                  </td>
                  {isAdmin && (
                    <td className="py-3 px-6 text-right">
                      {u.id !== user?.id ? (
                        <button
                          type="button"
                          onClick={() => handleToggleActive(u)}
                          className="text-xs underline text-[#57534E] hover:text-[#111110]"
                        >
                          {u.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      ) : (
                        <span className="text-[#A8A298]">—</span>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Security Audit Logs */}
      <div className="bg-white border border-[#E5DEC9] overflow-x-auto">
        <div className="px-6 py-4 border-b border-[#E5DEC9]">
          <h2 className="font-display text-2xl font-semibold text-[#111110]">
            Recent Audit Logs
          </h2>
        </div>
        {logs.length === 0 ? (
          <p className="p-8 text-xs text-center text-[#78716C]">No audit entries yet.</p>
        ) : (
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[#E5DEC9] text-left text-[#78716C] bg-[#FAF8F3]">
                <th className="py-2.5 px-6 font-medium">Timestamp</th>
                <th className="py-2.5 px-4 font-medium">User</th>
                <th className="py-2.5 px-4 font-medium">Event</th>
                <th className="py-2.5 px-6 font-medium">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F0EAE0]">
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="py-2.5 px-6 text-[#57534E] whitespace-nowrap">
                    {formatDateTime(l.createdAt)}
                  </td>
                  <td className="py-2.5 px-4 font-medium text-[#111110]">{l.userName || 'System'}</td>
                  <td className="py-2.5 px-4 num text-[11px] text-[#8C6621]">{l.action}</td>
                  <td className="py-2.5 px-6 text-[#57534E]">{l.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Add User Modal */}
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add Staff Member" maxWidth="max-w-md">
        <form onSubmit={handleCreateUser} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Full name *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Username *</label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. billing1"
                className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9]"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Email address *</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Phone</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm num bg-[#FAF8F3] border border-[#E5DEC9]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Role</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9]"
              >
                <option value="staff">Billing Staff</option>
                <option value="manager">Manager</option>
                <option value="admin">Admin</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Temporary password (min 8 chars) *</label>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9]"
            />
          </div>
          <div className="flex justify-end gap-3 pt-4 border-t border-[#E5DEC9]">
            <button
              type="button"
              onClick={() => setAddOpen(false)}
              className="px-4 py-2 text-xs border border-[#E5DEC9]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium bg-[#111110] text-white disabled:opacity-50"
            >
              {saving ? 'Creating…' : 'Create Account'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Change Password Modal */}
      <Modal
        open={pwOpen}
        onClose={() => setPwOpen(false)}
        title="Change My Password"
        maxWidth="max-w-sm"
      >
        <form onSubmit={handleChangeOwnPassword} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Current password *</label>
            <input
              type="password"
              required
              value={curPw}
              onChange={(e) => setCurPw(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">New password (min 8 chars) *</label>
            <input
              type="password"
              required
              minLength={8}
              value={newPw}
              onChange={(e) => setNewPw(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-[#FAF8F3] border border-[#E5DEC9]"
            />
          </div>
          <div className="flex justify-end gap-3 pt-4 border-t border-[#E5DEC9]">
            <button
              type="button"
              onClick={() => setPwOpen(false)}
              className="px-4 py-2 text-xs border border-[#E5DEC9]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={pwSaving}
              className="px-4 py-2 text-xs font-medium bg-[#111110] text-white disabled:opacity-50"
            >
              {pwSaving ? 'Updating…' : 'Update Password'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
