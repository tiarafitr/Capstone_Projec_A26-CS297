import { useCallback, useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { KeyRound, Pencil, Plus, UserRound, UserRoundX } from 'lucide-react';
import Badge from '../../../components/ui/Badge.jsx';
import Button from '../../../components/ui/Button.jsx';
import Card from '../../../components/ui/Card.jsx';
import Input from '../../../components/ui/Input.jsx';
import Modal from '../../../components/ui/Modal.jsx';
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from '../../../components/ui/Table.jsx';
import { useAuth } from '../../auth/hooks/useAuth.js';
import { mapErrorMessage } from '../../../utils/mapErrorMessage.js';
import settingsService from '../services/settingsService.js';

const EMPTY_USER = { fullName: '', username: '', email: '', password: '', role: 'keeper', isActive: true };

function SettingsPage() {
  const { user } = useAuth();
  const canManageUsers = user?.permissions?.includes('users.manage');
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState(EMPTY_USER);
  const [editingUser, setEditingUser] = useState(null);
  const [showUserForm, setShowUserForm] = useState(false);
  const [passwordForm, setPasswordForm] = useState({ currentPassword: '', newPassword: '', confirmation: '' });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const loadUsers = useCallback(async () => {
    if (!canManageUsers) return;
    setLoading(true);
    setError('');
    try {
      setUsers(await settingsService.getUsers());
    } catch (requestError) {
      setError(mapErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [canManageUsers]);

  useEffect(() => { loadUsers(); }, [loadUsers]);

  if (!canManageUsers) return <Navigate to="/sales/new" replace />;

  function startCreate() {
    setEditingUser(null);
    setForm({ ...EMPTY_USER });
    setError('');
    setShowUserForm(true);
  }

  function startEdit(target) {
    setEditingUser(target);
    setForm({
      fullName: target.full_name,
      username: target.username,
      email: target.email ?? '',
      password: '',
      role: target.role,
      isActive: target.is_active,
    });
    setError('');
    setShowUserForm(true);
  }

  async function saveUser(event) {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      if (editingUser) {
        await settingsService.updateUser(editingUser.id, form);
        setNotice('Data pengguna berhasil diperbarui.');
      } else {
        await settingsService.createUser(form);
        setNotice('Pengguna baru berhasil ditambahkan.');
      }
      setShowUserForm(false);
      await loadUsers();
    } catch (requestError) {
      setError(mapErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  async function deactivate(target) {
    if (!window.confirm(`Nonaktifkan akun ${target.full_name}?`)) return;
    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      await settingsService.deactivateUser(target.id);
      setNotice(`Akun ${target.full_name} berhasil dinonaktifkan.`);
      await loadUsers();
    } catch (requestError) {
      setError(mapErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  async function changePassword(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    if (passwordForm.newPassword.length < 8) {
      setError('Kata sandi baru minimal 8 karakter.');
      return;
    }
    if (passwordForm.newPassword !== passwordForm.confirmation) {
      setError('Konfirmasi kata sandi baru tidak sama.');
      return;
    }
    setSubmitting(true);
    try {
      await settingsService.changePassword(passwordForm.currentPassword, passwordForm.newPassword);
      setPasswordForm({ currentPassword: '', newPassword: '', confirmation: '' });
      setNotice('Kata sandi berhasil diubah.');
    } catch (requestError) {
      setError(mapErrorMessage(requestError));
    } finally {
      setSubmitting(false);
    }
  }

  function updateForm(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  return (
    <div className="flex flex-col gap-5">
      {notice && <div role="status" className="rounded-lg bg-success-bg p-3 text-sm text-success-text">{notice}</div>}
      {error && !showUserForm && <div role="alert" className="rounded-lg bg-error-bg p-3 text-sm text-error">{error}</div>}
      <Card>
        <div className="mb-5 flex items-center gap-3"><span className="rounded-lg bg-primary-light p-2 text-primary"><KeyRound size={18} /></span><div><h2 className="font-semibold text-text-primary">Keamanan akun</h2><p className="mt-1 text-xs text-text-secondary">Ubah kata sandi untuk akun {user?.full_name || user?.username}.</p></div></div>
        <form onSubmit={changePassword} className="grid gap-4 md:grid-cols-3">
          <Input id="current-password" label="Kata sandi saat ini" type="password" autoComplete="current-password" required value={passwordForm.currentPassword} onChange={(event) => setPasswordForm((current) => ({ ...current, currentPassword: event.target.value }))} />
          <Input id="new-password" label="Kata sandi baru" type="password" autoComplete="new-password" minLength="8" required value={passwordForm.newPassword} onChange={(event) => setPasswordForm((current) => ({ ...current, newPassword: event.target.value }))} />
          <Input id="confirm-password" label="Ulangi kata sandi baru" type="password" autoComplete="new-password" minLength="8" required value={passwordForm.confirmation} onChange={(event) => setPasswordForm((current) => ({ ...current, confirmation: event.target.value }))} />
          <div className="md:col-span-3"><Button type="submit" isLoading={submitting}>Simpan kata sandi</Button></div>
        </form>
      </Card>

      <Card className="p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-5">
          <div className="flex items-center gap-3"><span className="rounded-lg bg-primary-light p-2 text-primary"><UserRound size={18} /></span><div><h2 className="font-semibold text-text-primary">Pengguna</h2><p className="mt-1 text-xs text-text-secondary">Kelola akses pemilik dan penjaga warung.</p></div></div>
          <Button onClick={startCreate}><Plus size={16} />Tambah pengguna</Button>
        </div>
        {loading ? <p className="p-6 text-sm text-text-secondary">Memuat pengguna...</p> : (
          <div className="overflow-x-auto">
            <Table><TableHead><TableRow><TableHeaderCell>Nama</TableHeaderCell><TableHeaderCell>Username</TableHeaderCell><TableHeaderCell>Email</TableHeaderCell><TableHeaderCell>Peran</TableHeaderCell><TableHeaderCell>Status</TableHeaderCell><TableHeaderCell className="text-right">Aksi</TableHeaderCell></TableRow></TableHead>
              <TableBody>{users.map((target) => <TableRow key={target.id}><TableCell className="font-medium">{target.full_name}{target.id === user?.id && <span className="ml-2 text-xs text-text-secondary">(Anda)</span>}</TableCell><TableCell>{target.username}</TableCell><TableCell>{target.email || '—'}</TableCell><TableCell className="capitalize">{target.role === 'owner' ? 'Pemilik' : 'Penjaga'}</TableCell><TableCell><Badge variant={target.is_active ? 'success' : 'neutral'}>{target.is_active ? 'Aktif' : 'Nonaktif'}</Badge></TableCell><TableCell><div className="flex justify-end gap-1"><button type="button" disabled={target.id === user?.id || submitting} onClick={() => startEdit(target)} aria-label={`Ubah ${target.full_name}`} className="rounded-lg p-2 text-text-secondary hover:bg-surface hover:text-primary disabled:opacity-40"><Pencil size={16} /></button>{target.is_active && <button type="button" disabled={target.id === user?.id || submitting} onClick={() => deactivate(target)} aria-label={`Nonaktifkan ${target.full_name}`} className="rounded-lg p-2 text-text-secondary hover:bg-error-bg hover:text-error disabled:opacity-40"><UserRoundX size={16} /></button>}</div></TableCell></TableRow>)}</TableBody>
            </Table>
          </div>
        )}
        {!loading && users.length === 0 && <p className="p-6 text-center text-sm text-text-secondary">Belum ada data pengguna.</p>}
      </Card>

      <Modal isOpen={showUserForm} onClose={submitting ? undefined : () => setShowUserForm(false)} title={editingUser ? 'Ubah pengguna' : 'Tambah pengguna'}>
        <form onSubmit={saveUser} className="flex flex-col gap-4">
          {error && <div role="alert" className="rounded-lg bg-error-bg p-3 text-sm text-error">{error}</div>}
          <Input id="user-full-name" label="Nama lengkap" required value={form.fullName} onChange={(event) => updateForm('fullName', event.target.value)} />
          {!editingUser && <Input id="user-username" label="Username" required value={form.username} onChange={(event) => updateForm('username', event.target.value)} />}
          <Input id="user-email" label="Email (opsional)" type="email" value={form.email} onChange={(event) => updateForm('email', event.target.value)} />
          <label className="flex flex-col gap-1 text-[13px] font-medium text-text-primary">Peran
            <select value={form.role} onChange={(event) => updateForm('role', event.target.value)} className="rounded-lg border border-border bg-white p-3 text-sm"><option value="keeper">Penjaga</option><option value="owner">Pemilik</option></select>
          </label>
          <Input id="user-password" label={editingUser ? 'Kata sandi baru (opsional)' : 'Kata sandi'} type="password" minLength="8" required={!editingUser} value={form.password} onChange={(event) => updateForm('password', event.target.value)} helperText={editingUser ? 'Kosongkan jika tidak ingin mengganti kata sandi.' : 'Minimal 8 karakter.'} />
          {editingUser && <label className="flex items-center gap-2 text-sm text-text-primary"><input type="checkbox" checked={form.isActive} onChange={(event) => updateForm('isActive', event.target.checked)} />Akun aktif</label>}
          <div className="flex justify-end gap-3 pt-2"><Button variant="secondary" disabled={submitting} onClick={() => setShowUserForm(false)}>Batal</Button><Button type="submit" isLoading={submitting}>Simpan</Button></div>
        </form>
      </Modal>
    </div>
  );
}

export default SettingsPage;
