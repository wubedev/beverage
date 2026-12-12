import { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import {
  getUsersApi,
  createUserApi,
  updateUserApi,
  resetUserEmailApi,
  sendUserVerificationApi,
  initiateUserRecoveryApi,
} from '../../services/auth.service';
import { useAuth } from '../../context/AuthContext';
import AdminPageShell from '../../components/admin/AdminPageShell';
import PageHeader from '../../components/admin/PageHeader';

const INITIAL_CREATE_FORM = {
  username: '',
  email: '',
  password: '',
  generate_temporary_password: true,
  full_name: '',
  role: 'staff',
  phone: '',
  vehicle_label: '',
};

const SECTIONS = [
  { key: 'staff', labelKey: 'users.sectionStaff', label: 'Staff', emptyKey: 'users.emptyStaff', emptyText: 'No staff accounts yet. Click "Add Staff" to create one.' },
  { key: 'driver', labelKey: 'users.sectionDrivers', label: 'Drivers', emptyKey: 'users.emptyDrivers', emptyText: 'No delivery drivers yet. Click "Add Driver" to create one.' },
  { key: 'manager', labelKey: 'users.sectionManagers', label: 'Managers', emptyKey: 'users.emptyManagers', emptyText: 'No manager accounts found.' },
  { key: 'admin', labelKey: 'users.sectionAdmins', label: 'Administrators', emptyKey: 'users.emptyAdmins', emptyText: 'No administrator accounts found.' },
  { key: 'retailer', labelKey: 'users.sectionRetailers', label: 'Retailers / Customers', emptyKey: 'users.emptyRetailers', emptyText: 'No customer/retailer accounts found.' },
];

const ROLE_LABELS = {
  staff: 'Staff',
  driver: 'Driver',
  manager: 'Manager',
  admin: 'Administrator',
  retailer: 'Retailer / Customer',
};

const ROLE_BADGE_CLASSES = {
  staff: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/25',
  driver: 'bg-amber-500/15 text-amber-300 border-amber-500/25',
  manager: 'bg-violet-500/15 text-violet-300 border-violet-500/25',
  admin: 'bg-rose-500/15 text-rose-300 border-rose-500/25',
  retailer: 'bg-blue-500/15 text-blue-300 border-blue-500/25',
};

export default function UsersPage() {
  const { t } = useTranslation();
  const { user: currentUser } = useAuth();
  const roleLabel = (role) => t(`roles.${role}`, ROLE_LABELS[role] || role);
  const isOwner = Boolean(
    currentUser?.is_protected_owner ||
    Number(currentUser?.user_id) === 1 ||
    String(currentUser?.email || '').trim().toLowerCase() === 'admin@wube.com'
  );

  const [users, setUsers] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [pinnedUserIds, setPinnedUserIds] = useState(() => {
    try {
      const raw = window.localStorage.getItem('wube_admin_pinned_user_ids');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.map(Number).filter(Number.isFinite) : [];
    } catch {
      return [];
    }
  });
  const [activeTab, setActiveTab] = useState('all');
  const [showInactive, setShowInactive] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(INITIAL_CREATE_FORM);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [tempCredentialBanner, setTempCredentialBanner] = useState(null);
  const [copiedTemp, setCopiedTemp] = useState(false);

  // User Details modal state
  const [detailsUser, setDetailsUser] = useState(null);

  // Edit modal state
  const [editingUser, setEditingUser] = useState(null);
  const [editForm, setEditForm] = useState({ full_name: '', email: '', phone: '', role: 'staff', is_active: true });
  const [savingEdit, setSavingEdit] = useState(false);

  // Temporary password modal state (secondary)
  const [resetUser, setResetUser] = useState(null);
  const [resetAutoTemp, setResetAutoTemp] = useState(true);
  const [resetPasswordInput, setResetPasswordInput] = useState('');
  const [savingReset, setSavingReset] = useState(false);

  // Admin Reset Recovery Email modal state
  const [emailResetUser, setEmailResetUser] = useState(null);
  const [emailResetValue, setEmailResetValue] = useState('');
  const [emailSendVerification, setEmailSendVerification] = useState(true);
  const [emailResetReason, setEmailResetReason] = useState('');
  const [savingEmailReset, setSavingEmailReset] = useState(false);
  const [sendingVerifyId, setSendingVerifyId] = useState(null);

  // Admin-Managed One-Time 6-Digit Reset Code modal state
  const [recoveryTarget, setRecoveryTarget] = useState(null);
  const [recoveryReason, setRecoveryReason] = useState('');
  const [sendingRecovery, setSendingRecovery] = useState(false);
  const [generatedResetCode, setGeneratedResetCode] = useState(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const load = async () => {
    const r = await getUsersApi();
    if (r?.success) setUsers(r.data || []);
    else if (r?.message) setError(r.message);
  };

  useEffect(() => {
    load();
  }, []);

  const canManageTarget = (target) => {
    if (!target) return false;
    const isSelf = Number(target.user_id) === Number(currentUser?.user_id);
    if (isSelf) return true;
    if (target.is_protected_owner || target.is_protected_account) return false;
    if (target.role === 'admin' || target.role === 'manager') return false;
    return true;
  };

  const canResetUserEmail = (target) => {
    if (!target) return false;
    const isSelf = Number(target.user_id) === Number(currentUser?.user_id);
    if (isSelf) return true;
    if (isOwner) return !target.is_protected_owner;
    if (target.is_protected_owner || target.is_protected_account) return false;
    if (target.role === 'admin') return false;
    return true;
  };

  const canInitiateRecovery = (target) => {
    if (!target || !target.is_active) return false;
    if (!String(target.email || '').trim()) return false;
    if (isOwner) return true;
    if (target.role === 'admin' || target.is_protected_owner || target.is_protected_account) return false;
    return true;
  };

  const pinnedSet = useMemo(() => new Set(pinnedUserIds), [pinnedUserIds]);

  const togglePinUser = (userId) => {
    const idNum = Number(userId);
    if (!Number.isFinite(idNum)) return;
    setPinnedUserIds((prev) => {
      const next = prev.includes(idNum)
        ? prev.filter((id) => id !== idNum)
        : [idNum, ...prev];
      try {
        window.localStorage.setItem('wube_admin_pinned_user_ids', JSON.stringify(next));
      } catch {
        // Ignore storage quota / private browsing errors cleanly
      }
      return next;
    });
  };

  const openCreateForRole = (role) => {
    setError('');
    setNotice('');
    if (role === 'admin' && !isOwner) {
      setError(t('users.ownerOnlyAdminErr', 'Only the protected owner account (admin@wube.com) can create new administrators.'));
      return;
    }
    setForm({ ...INITIAL_CREATE_FORM, role });
    setShowForm(true);
  };

  const showTempCredentials = (userObj, tempPassword, actionLabel) => {
    if (!tempPassword) return;
    setCopiedTemp(false);
    setTempCredentialBanner({
      actionLabel,
      full_name: userObj?.full_name,
      username: userObj?.username,
      email: userObj?.email,
      role: userObj?.role,
      temporary_password: tempPassword,
    });
  };

  const handleCopyTemp = async () => {
    if (!tempCredentialBanner?.temporary_password) return;
    try {
      await navigator.clipboard.writeText(tempCredentialBanner.temporary_password);
      setCopiedTemp(true);
    } catch {
      setCopiedTemp(false);
    }
  };

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    const payload = {
      username: form.username.trim(),
      email: form.email.trim(),
      full_name: form.full_name.trim(),
      role: form.role,
      phone: form.phone.trim() || undefined,
      ...(form.role === 'driver' && form.vehicle_label.trim() ? { vehicle_label: form.vehicle_label.trim() } : {}),
      generate_temporary_password: form.generate_temporary_password,
      ...(form.generate_temporary_password ? {} : { password: form.password }),
    };

    const res = await createUserApi(payload);
    if (res?.success) {
      await load();
      setShowForm(false);
      setForm(INITIAL_CREATE_FORM);
      setNotice(t('users.accountCreatedNotice', 'Account created for {{name}} ({{role}}). Password change is required on first login.', {
        name: res.data?.full_name || payload.full_name,
        role: roleLabel(payload.role)
      }));
      const tempPw = res.temporary_password || res.data?.temporary_password;
      if (tempPw) {
        showTempCredentials(res.data, tempPw, t('users.tempPwCreatedLabel', 'Temporary Password Generated (Account Created)'));
      }
    } else {
      setError(res?.message || t('users.createFailed', 'Failed to create user'));
    }
  };

  const openEditModal = (u) => {
    if (!canManageTarget(u)) return;
    setError('');
    setNotice('');
    setEditingUser(u);
    setEditForm({
      full_name: u.full_name || '',
      email: u.email || '',
      phone: u.phone || '',
      role: u.role || 'staff',
      is_active: Boolean(u.is_active),
    });
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!editingUser) return;
    setError('');
    setSavingEdit(true);
    try {
      const isSelf = Number(editingUser.user_id) === Number(currentUser?.user_id);
      const payload = {
        full_name: editForm.full_name.trim(),
        email: editForm.email.trim().toLowerCase(),
        phone: editForm.phone.trim() || null,
        ...(isSelf ? {} : { role: editForm.role, is_active: editForm.is_active }),
      };
      const res = await updateUserApi(editingUser.user_id, payload);
      if (res?.success) {
        await load();
        setEditingUser(null);
        setNotice(t('users.updatedNotice', 'Updated user {{name}}.', { name: res.data?.full_name || editingUser.full_name }));
      } else {
        setError(res?.message || t('users.updateFailed', 'Failed to update user'));
      }
    } finally {
      setSavingEdit(false);
    }
  };

  const openResetModal = (u) => {
    if (!canManageTarget(u)) return;
    setError('');
    setNotice('');
    setResetUser(u);
    setResetAutoTemp(true);
    setResetPasswordInput('');
  };

  const handleResetSubmit = async (e) => {
    e.preventDefault();
    if (!resetUser) return;
    setError('');
    if (!resetAutoTemp && resetPasswordInput.length < 8) {
      setError(t('users.tempPwMin8Err', 'Temporary password must be at least 8 characters.'));
      return;
    }

    setSavingReset(true);
    try {
      const payload = resetAutoTemp
        ? { generate_temporary_password: true }
        : { password: resetPasswordInput, must_change_password: true };
      const res = await updateUserApi(resetUser.user_id, payload);
      if (res?.success) {
        await load();
        const target = resetUser;
        setResetUser(null);
        setResetPasswordInput('');
        setNotice(t('users.passwordResetNotice', 'Password reset for {{name}}. Previous sessions revoked and password change required on next login.', { name: target.full_name }));
        const tempPw = res.temporary_password || res.data?.temporary_password;
        if (tempPw) {
          showTempCredentials(res.data || target, tempPw, t('users.tempPwResetLabel', 'Temporary Password Generated (Password Reset)'));
        }
      } else {
        setError(res?.message || t('users.resetPwFailed', 'Failed to reset password'));
      }
    } finally {
      setSavingReset(false);
    }
  };

  const openEmailResetModal = (u) => {
    if (!canResetUserEmail(u)) return;
    setError('');
    setNotice('');
    setEmailResetUser(u);
    setEmailResetValue(u.email || '');
    setEmailSendVerification(true);
    setEmailResetReason('');
  };

  const handleEmailResetSubmit = async (e) => {
    e.preventDefault();
    if (!emailResetUser) return;
    setError('');
    const nextEmail = emailResetValue.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
      setError(t('users.validRecoveryEmailErr', 'Please enter a valid recovery email address.'));
      return;
    }
    setSavingEmailReset(true);
    try {
      const res = await resetUserEmailApi(emailResetUser.user_id, {
        email: nextEmail,
        send_verification_email: emailSendVerification,
        ...(emailResetReason.trim() ? { reason: emailResetReason.trim() } : {}),
      });
      if (res?.success) {
        await load();
        const targetName = emailResetUser.full_name;
        setEmailResetUser(null);
        setNotice(
          res.verification_email_notice
            ? `${t('users.emailUpdatedUnverified', 'Email updated for {{name}} ({{email}}) as unverified.', { name: targetName, email: nextEmail })} ${res.verification_email_notice}`
            : res.verification_email_sent
              ? t('users.emailUpdatedSentVerify', 'Email updated for {{name}} ({{email}}) as unverified and a verification link was sent to confirm ownership.', { name: targetName, email: nextEmail })
              : t('users.emailUpdatedPendingConfirm', 'Email updated for {{name}} ({{email}}) as unverified until confirmed.', { name: targetName, email: nextEmail })
        );
      } else {
        setError(res?.message || t('users.resetEmailFailed', 'Failed to reset user email'));
      }
    } finally {
      setSavingEmailReset(false);
    }
  };

  const handleSendVerification = async (u) => {
    if (!canResetUserEmail(u) || !u.is_active) return;
    setError('');
    setNotice('');
    setSendingVerifyId(u.user_id);
    try {
      const res = await sendUserVerificationApi(u.user_id);
      if (res?.success) {
        setNotice(t('users.verificationLinkSentNotice', 'Single-use email verification link sent to {{name}} ({{email}}).', { name: u.full_name, email: u.email }));
      } else {
        setError(res?.message || t('users.sendVerificationFailed', 'Unable to send verification link right now.'));
      }
    } finally {
      setSendingVerifyId(null);
    }
  };

  const openRecoveryModal = (u) => {
    if (!canInitiateRecovery(u)) return;
    setError('');
    setNotice('');
    setRecoveryTarget(u);
    setRecoveryReason('');
    setGeneratedResetCode(null);
    setCopiedCode(false);
  };

  const closeRecoveryModal = () => {
    setRecoveryTarget(null);
    setRecoveryReason('');
    setGeneratedResetCode(null);
    setCopiedCode(false);
  };

  const handleInitiateRecoverySubmit = async (e) => {
    e.preventDefault();
    if (!recoveryTarget) return;
    setError('');
    setSendingRecovery(true);
    try {
      const res = await initiateUserRecoveryApi(
        recoveryTarget.user_id,
        recoveryReason.trim() ? { reason: recoveryReason.trim() } : {}
      );
      if (res?.success && res?.data?.reset_code) {
        setGeneratedResetCode({
          code: res.data.reset_code,
          expiresInMinutes: res.data.expires_in_minutes || 20,
          targetEmail: res.data.target_email || recoveryTarget.email,
          targetName: recoveryTarget.full_name,
        });
        setCopiedCode(false);
        setNotice(
          t('users.resetCodeGeneratedNotice', 'One-time 6-digit password reset code generated for {{name}} ({{email}}). Deliver it securely outside the app.', {
            name: recoveryTarget.full_name,
            email: recoveryTarget.email
          })
        );
      } else {
        setError(res?.message || t('users.generateResetCodeFailed', 'Unable to generate password reset code right now.'));
      }
    } finally {
      setSendingRecovery(false);
    }
  };

  const handleCopyResetCode = async () => {
    if (!generatedResetCode?.code) return;
    try {
      await navigator.clipboard.writeText(generatedResetCode.code);
      setCopiedCode(true);
    } catch {
      setCopiedCode(false);
    }
  };

  const toggleActive = async (u) => {
    if (Number(u.user_id) === Number(currentUser?.user_id) || !canManageTarget(u)) return;
    setError('');
    setNotice('');
    const res = await updateUserApi(u.user_id, { is_active: !u.is_active });
    if (res?.success) {
      await load();
      setNotice(
        !u.is_active
          ? t('retailers.nowActiveMsg', '{{name}} is now Active.', { name: u.full_name })
          : t('users.nowInactiveMsg', '{{name}} is now Inactive.', { name: u.full_name })
      );
    } else {
      setError(res?.message || t('users.statusUpdateFailed', 'Could not update account status'));
    }
  };

  const visibleUsers = useMemo(() => {
    const base = showInactive ? users : users.filter((u) => u.is_active);
    const cleanQuery = searchQuery.trim().toLowerCase();
    const filtered = !cleanQuery
      ? base
      : base.filter((u) => {
          const email = String(u.email || '').toLowerCase();
          const fullName = String(u.full_name || '').toLowerCase();
          const username = String(u.username || '').toLowerCase();
          const phone = String(u.phone || '').toLowerCase();
          return (
            email.includes(cleanQuery) ||
            fullName.includes(cleanQuery) ||
            username.includes(cleanQuery) ||
            phone.includes(cleanQuery)
          );
        });
    return [...filtered].sort((a, b) => {
      const aPinned = pinnedSet.has(Number(a.user_id)) ? 1 : 0;
      const bPinned = pinnedSet.has(Number(b.user_id)) ? 1 : 0;
      if (aPinned !== bPinned) return bPinned - aPinned;
      return Number(a.user_id) - Number(b.user_id);
    });
  }, [users, showInactive, searchQuery, pinnedSet]);

  const pinnedUsers = useMemo(
    () => visibleUsers.filter((u) => pinnedSet.has(Number(u.user_id))),
    [visibleUsers, pinnedSet]
  );

  const sectionGroups = useMemo(() => {
    const map = {};
    for (const s of SECTIONS) map[s.key] = [];
    for (const u of visibleUsers) {
      if (map[u.role]) map[u.role].push(u);
    }
    return map;
  }, [visibleUsers]);

  const sectionsToRender = activeTab === 'all'
    ? SECTIONS
    : SECTIONS.filter((s) => s.key === activeTab);

  const renderUserRow = (u, keyPrefix = 'role') => {
    const isSelf = Number(u.user_id) === Number(currentUser?.user_id);
    const manageable = canManageTarget(u);
    const isPinned = pinnedSet.has(Number(u.user_id));

    return (
      <tr key={`${keyPrefix}-${u.user_id}`} className="border-b border-white/5 hover:bg-white/5 transition-colors">
        <td className="py-3 px-4 font-medium text-white">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setDetailsUser(u)}
              className="text-left font-medium text-white hover:text-pink-300 underline decoration-white/20 underline-offset-2 transition"
              title={t('users.openDetailsTitle', 'Open user details')}
            >
              {u.full_name}
            </button>
            {isPinned && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                {t('users.pinned', 'Pinned')}
              </span>
            )}
            {isSelf && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-slate-300">{t('users.you', 'You')}</span>
            )}
            {u.is_protected_owner && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                {t('users.protectedOwner', 'Protected Owner')}
              </span>
            )}
            {!u.is_protected_owner && u.is_protected_account && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-300 border border-purple-500/30">
                {t('users.protected', 'Protected')}
              </span>
            )}
            {u.vehicle_label && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-white/10">
                {u.vehicle_label}
              </span>
            )}
          </div>
        </td>
        <td className="py-3 px-4 text-slate-300">
          <div className="font-medium text-slate-200">{u.username || '—'}</div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
            <span>{u.email}</span>
            {u.email_verified === true && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/25">
                {t('users.verified', 'Verified')}
              </span>
            )}
            {u.email_verified === false && (
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/25">
                {t('users.unverified', 'Unverified')}
              </span>
            )}
          </div>
        </td>
        <td className="py-3 px-4 text-slate-300 font-mono text-xs">{u.phone || '—'}</td>
        <td className="py-3 px-4 text-center">
          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium capitalize border ${ROLE_BADGE_CLASSES[u.role] || 'bg-blue-500/15 text-blue-400 border-blue-500/20'}`}>
            {roleLabel(u.role)}
          </span>
        </td>
        <td className="py-3 px-4 text-center">
          {u.must_change_password ? (
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-amber-500/15 text-amber-300 border border-amber-500/25">
              {t('users.resetRequired', 'Reset Required')}
            </span>
          ) : (
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/25">
              {t('common.active', 'Active')}
            </span>
          )}
        </td>
        <td className="py-3 px-4 text-center">
          {u.is_active ? (
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-green-500/15 text-green-400 border border-green-500/20">
              {t('common.active', 'Active')}
            </span>
          ) : (
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-red-500/15 text-red-400 border border-red-500/20">
              {t('common.inactive', 'Inactive')}
            </span>
          )}
        </td>
        <td className="py-3 px-4 text-right whitespace-nowrap space-x-3">
          <button
            type="button"
            onClick={() => togglePinUser(u.user_id)}
            className={`text-xs font-medium transition min-h-[44px] ${
              isPinned ? 'text-amber-300 hover:text-amber-200' : 'text-slate-400 hover:text-slate-200'
            }`}
            title={isPinned ? t('users.unpinTitle', 'Unpin user from top') : t('users.pinTitle', 'Pin user to top')}
          >
            {isPinned ? t('users.unpin', 'Unpin') : t('users.pin', 'Pin')}
          </button>
          <button
            type="button"
            onClick={() => setDetailsUser(u)}
            className="text-xs font-medium text-sky-300 hover:text-sky-200 transition min-h-[44px]"
          >
            {t('common.details', 'Details')}
          </button>
          {canInitiateRecovery(u) && (
            <button
              type="button"
              onClick={() => openRecoveryModal(u)}
              className="text-xs font-medium text-amber-300 hover:text-amber-200 transition min-h-[44px]"
            >
              {t('users.resetPassword', 'Reset Password')}
            </button>
          )}
          {manageable ? (
            <>
              <button
                type="button"
                onClick={() => openEditModal(u)}
                className="text-xs font-medium text-slate-300 hover:text-white transition min-h-[44px]"
              >
                {t('common.edit', 'Edit')}
              </button>
              {u.email_verified === false && u.is_active && canResetUserEmail(u) && (
                <button
                  type="button"
                  onClick={() => handleSendVerification(u)}
                  disabled={sendingVerifyId === u.user_id}
                  className="text-xs font-medium text-emerald-300 hover:text-emerald-200 transition min-h-[44px] disabled:opacity-50"
                >
                  {sendingVerifyId === u.user_id ? t('common.sending', 'Sending...') : t('users.sendVerification', 'Send Verification')}
                </button>
              )}
              <button
                type="button"
                onClick={() => openEmailResetModal(u)}
                className="text-xs font-medium text-cyan-300 hover:text-cyan-200 transition min-h-[44px]"
              >
                {t('users.resetEmail', 'Reset Email')}
              </button>
              {!isSelf && (
                <button
                  type="button"
                  onClick={() => toggleActive(u)}
                  className={`text-xs font-medium transition min-h-[44px] ${
                    u.is_active ? 'text-red-400 hover:text-red-300' : 'text-green-400 hover:text-green-300'
                  }`}
                >
                  {u.is_active ? t('common.deactivate', 'Deactivate') : t('common.activate', 'Activate')}
                </button>
              )}
            </>
          ) : canResetUserEmail(u) || canInitiateRecovery(u) ? (
            <>
              {u.email_verified === false && u.is_active && canResetUserEmail(u) && (
                <button
                  type="button"
                  onClick={() => handleSendVerification(u)}
                  disabled={sendingVerifyId === u.user_id}
                  className="text-xs font-medium text-emerald-300 hover:text-emerald-200 transition min-h-[44px] disabled:opacity-50"
                >
                  {sendingVerifyId === u.user_id ? t('common.sending', 'Sending...') : t('users.sendVerification', 'Send Verification')}
                </button>
              )}
              {canResetUserEmail(u) && (
                <button
                  type="button"
                  onClick={() => openEmailResetModal(u)}
                  className="text-xs font-medium text-cyan-300 hover:text-cyan-200 transition min-h-[44px]"
                >
                  {t('users.resetEmail', 'Reset Email')}
                </button>
              )}
            </>
          ) : (
            <span className="text-xs text-slate-500 italic">{t('users.protected', 'Protected')}</span>
          )}
        </td>
      </tr>
    );
  };

  return (
    <AdminPageShell accent="#ec4899">
      <PageHeader
        title={t('users.pageTitle', 'Users & Team Access')}
        subtitle={t('users.pageSubtitle', 'Operational Staff & Drivers first, with protected Admin and Manager controls')}
        fallbackTo="/admin"
      />

      {/* Primary Role Creation Actions */}
      <div className="rounded-2xl bg-slate-900/60 border border-white/10 p-4 mb-6 shadow-xl shadow-black/20">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => openCreateForRole('staff')}
              className="bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold px-4 py-2.5 rounded-lg text-sm transition min-h-[44px]"
            >
              + {t('users.addStaff', 'Add Staff')}
            </button>
            <button
              type="button"
              onClick={() => openCreateForRole('driver')}
              className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold px-4 py-2.5 rounded-lg text-sm transition min-h-[44px]"
            >
              + {t('users.addDriver', 'Add Driver')}
            </button>
            <button
              type="button"
              onClick={() => openCreateForRole('manager')}
              className="bg-violet-500/20 hover:bg-violet-500/30 text-violet-200 border border-violet-500/40 font-medium px-4 py-2.5 rounded-lg text-sm transition min-h-[44px]"
            >
              + {t('users.addManager', 'Add Manager')}
            </button>
            <button
              type="button"
              onClick={() => openCreateForRole('admin')}
              disabled={!isOwner}
              title={isOwner ? t('users.createAdminOwnerTitle', 'Create Administrator (Owner Controlled)') : t('users.restrictedOwnerOnly', 'Restricted: Protected Owner Only')}
              className={`px-4 py-2.5 rounded-lg text-sm font-medium border transition min-h-[44px] ${
                isOwner
                  ? 'bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border-rose-500/40'
                  : 'bg-slate-800/40 text-slate-500 border-white/5 cursor-not-allowed'
              }`}
            >
              + {t('users.addAdminRestricted', 'Add Administrator (Restricted)')}
            </button>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showInactive}
              onChange={(e) => setShowInactive(e.target.checked)}
              className="rounded border-white/20 bg-slate-800 text-pink-500"
            />
            {t('users.showInactive', 'Show archived/inactive accounts')}
          </label>
        </div>

        {/* Search Users by Email / Name / Username / Phone */}
        <div className="mt-4 pt-3.5 border-t border-white/10 flex flex-col sm:flex-row sm:items-center gap-3">
          <div className="relative flex-1">
            <label htmlFor="admin-user-search" className="sr-only">
              {t('users.searchAriaLabel', 'Search users by email, name, username, or phone')}
            </label>
            <input
              id="admin-user-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('users.searchPlaceholder', 'Search users by email address, name, username, or phone...')}
              className="w-full bg-slate-950/70 border border-white/15 rounded-xl pl-4 pr-16 py-2.5 text-sm text-white placeholder-slate-400 focus:outline-none focus:border-pink-500/60 focus:ring-2 focus:ring-pink-500/20"
            />
            {searchQuery.trim() && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 px-2 py-1 rounded-md bg-white/10 hover:bg-white/20 text-xs text-slate-200 transition"
              >
                {t('common.clear', 'Clear')}
              </button>
            )}
          </div>
          <div className="text-xs text-slate-400 whitespace-nowrap">
            {searchQuery.trim()
              ? t('users.foundCount', 'Found {{count}} matching users', { count: visibleUsers.length })
              : t('users.totalPinnedSummary', '{{total}} total users · {{pinned}} pinned', { total: visibleUsers.length, pinned: pinnedUsers.length })}
          </div>
        </div>
      </div>

      {/* Prominent Operational Cards + Tabs (Staff & Drivers first) */}
      <div className="flex flex-wrap gap-2 mb-6">
        <button
          type="button"
          onClick={() => setActiveTab('all')}
          className={`px-4 py-2 rounded-xl text-sm font-medium border transition min-h-[40px] ${
            activeTab === 'all'
              ? 'bg-white text-slate-950 border-white'
              : 'bg-slate-900/70 text-slate-300 border-white/10 hover:bg-white/5'
          }`}
        >
          {t('users.allSections', 'All Sections')} ({visibleUsers.length})
        </button>
        {SECTIONS.map((s) => {
          const count = sectionGroups[s.key]?.length || 0;
          const isOp = s.key === 'staff' || s.key === 'driver';
          return (
            <button
              key={s.key}
              type="button"
              onClick={() => setActiveTab(s.key)}
              className={`px-4 py-2 rounded-xl text-sm font-medium border transition min-h-[40px] ${
                activeTab === s.key
                  ? 'bg-pink-500 text-white keep-white border-pink-500'
                  : isOp
                    ? 'bg-slate-800/90 text-white border-white/15 hover:bg-slate-800'
                    : 'bg-slate-900/60 text-slate-300 border-white/10 hover:bg-white/5'
              }`}
            >
              {t(s.labelKey, s.label)} ({count})
            </button>
          );
        })}
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm mb-4">
          {error}
        </div>
      )}

      {notice && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-sm mb-4">
          {notice}
        </div>
      )}

      {tempCredentialBanner && (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-100 mb-6 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-amber-300">
              {tempCredentialBanner.actionLabel}
            </span>
            <button
              type="button"
              onClick={() => setTempCredentialBanner(null)}
              className="text-xs text-slate-300 hover:text-white px-2 py-1 rounded bg-white/5"
            >
              {t('common.dismiss', 'Dismiss')}
            </button>
          </div>
          <p className="text-sm">
            {t('users.userLabel', 'User')}: <strong>{tempCredentialBanner.full_name}</strong> ({tempCredentialBanner.username || tempCredentialBanner.email}) · {t('users.role', 'Role')}:{' '}
            <span>{roleLabel(tempCredentialBanner.role)}</span>
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <code className="px-3 py-1.5 rounded-lg bg-slate-950 border border-amber-500/40 text-amber-300 font-mono text-sm select-all">
              {tempCredentialBanner.temporary_password}
            </code>
            <button
              type="button"
              onClick={handleCopyTemp}
              className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition min-h-[36px]"
            >
              {copiedTemp ? t('common.copied', 'Copied!') : t('users.copyTempPassword', 'Copy Temporary Password')}
            </button>
          </div>
          <p className="text-xs text-amber-200/80">
            {t('users.tempPasswordOneTimeHint', 'Save and share securely right now — this temporary password will not be displayed again, and the user will be forced to change it immediately after signing in.')}
          </p>
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleCreateSubmit}
          className="rounded-2xl bg-slate-900/70 border border-white/10 p-5 mb-6 grid grid-cols-1 sm:grid-cols-2 gap-3 shadow-xl shadow-black/20"
        >
          <div className="sm:col-span-2 flex items-center justify-between border-b border-white/10 pb-2 mb-1">
            <h2 className="text-base font-semibold text-white">
              {t('users.addNewAccountTitle', 'Add New {{role}} Account', { role: roleLabel(form.role) })}
            </h2>
            <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${ROLE_BADGE_CLASSES[form.role] || ''}`}>
              {roleLabel(form.role)}
            </span>
          </div>
          <input
            value={form.full_name}
            onChange={(e) => setForm({ ...form, full_name: e.target.value })}
            placeholder={`${t('common.fullName', 'Full name')} *`}
            required
            className="w-full bg-slate-800/50 border border-white/10 rounded-lg px-3 py-2 text-base sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-pink-500/50 focus:ring-1 focus:ring-pink-500/30"
          />
          <input
            value={form.username}
            onChange={(e) => setForm({ ...form, username: e.target.value })}
            placeholder={`${t('users.username', 'Username')} *`}
            required
            className="w-full bg-slate-800/50 border border-white/10 rounded-lg px-3 py-2 text-base sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-pink-500/50 focus:ring-1 focus:ring-pink-500/30"
          />
          <input
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder={`${t('common.email', 'Email')} *`}
            required
            className="w-full bg-slate-800/50 border border-white/10 rounded-lg px-3 py-2 text-base sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-pink-500/50 focus:ring-1 focus:ring-pink-500/30"
          />
          <input
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            placeholder={t('users.phonePlaceholder', 'Phone (e.g. 0911223344)')}
            className="w-full bg-slate-800/50 border border-white/10 rounded-lg px-3 py-2 text-base sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-pink-500/50 focus:ring-1 focus:ring-pink-500/30"
          />

          {form.role === 'driver' && (
            <input
              value={form.vehicle_label}
              onChange={(e) => setForm({ ...form, vehicle_label: e.target.value })}
              placeholder={t('users.vehicleLabelPlaceholder', 'Vehicle / Car Label (e.g. Company Car 3)')}
              className="sm:col-span-2 w-full bg-slate-800/50 border border-amber-500/30 rounded-lg px-3 py-2 text-base sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
            />
          )}

          <div className="sm:col-span-2 flex items-center gap-2 px-1">
            <input
              id="gen-temp-pw"
              type="checkbox"
              checked={form.generate_temporary_password}
              onChange={(e) => setForm({ ...form, generate_temporary_password: e.target.checked })}
              className="rounded border-white/20 bg-slate-800 text-red-500 focus:ring-red-500"
            />
            <label htmlFor="gen-temp-pw" className="text-xs sm:text-sm text-slate-300">
              {t('users.generateTempPwAuto', 'Generate secure one-time temporary password automatically')}
            </label>
          </div>

          {!form.generate_temporary_password && (
            <input
              type="password"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder={t('users.initialTempPwPlaceholder', 'Initial temporary password (min 8 chars)')}
              required
              minLength={8}
              className="sm:col-span-2 w-full bg-slate-800/50 border border-white/10 rounded-lg px-3 py-2 text-base sm:text-sm text-white placeholder-slate-500 focus:outline-none focus:border-pink-500/50 focus:ring-1 focus:ring-pink-500/30"
            />
          )}

          {form.role === 'driver' && (
            <div className="sm:col-span-2 p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-200 text-xs">
              {t('users.driverPreserveHint', 'Existing drivers Seid and Biniyam remain preserved. Any new driver created here is registered as an assignable company delivery driver.')}
            </div>
          )}

          <div className="sm:col-span-2 flex items-center gap-3">
            <button
              type="submit"
              className="bg-red-500 hover:bg-red-600 text-white keep-white px-4 py-2.5 rounded-lg text-sm font-medium transition min-h-[44px]"
            >
              {t('users.createRoleBtn', 'Create {{role}}', { role: roleLabel(form.role) })}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                setForm(INITIAL_CREATE_FORM);
              }}
              className="bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10 px-4 py-2.5 rounded-lg text-sm font-medium transition min-h-[44px]"
            >
              {t('common.cancel', 'Cancel')}
            </button>
          </div>
        </form>
      )}

      {/* Pinned Priority Users (appear at top across filters & search) */}
      {pinnedUsers.length > 0 && (
        <section className="overflow-hidden rounded-2xl bg-amber-500/5 border border-amber-500/30 shadow-xl shadow-black/20 mb-6">
          <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 bg-amber-500/10 border-b border-amber-500/20">
            <div className="flex items-center gap-2.5">
              <h2 className="text-base font-semibold text-amber-200">{t('users.pinnedUsers', 'Pinned Users')}</h2>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-amber-500/20 text-amber-200 border border-amber-500/30">
                {pinnedUsers.length}
              </span>
            </div>
            <span className="text-xs text-amber-200/80">{t('users.pinnedStayTopHint', 'Pinned users stay at the top for quick access')}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-900/40 border-b border-white/5">
                <tr>
                  <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">{t('common.name', 'Name')}</th>
                  <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">{t('users.usernameEmailCol', 'Username / Email')}</th>
                  <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">{t('common.phone', 'Phone')}</th>
                  <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider text-center">{t('users.role', 'Role')}</th>
                  <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider text-center">{t('users.passwordCol', 'Password')}</th>
                  <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider text-center">{t('common.status', 'Status')}</th>
                  <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider text-right">{t('common.actions', 'Actions')}</th>
                </tr>
              </thead>
              <tbody>
                {pinnedUsers.map((u) => renderUserRow(u, 'pinned'))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Role Sections */}
      <div className="space-y-6">
        {sectionsToRender.map((section) => {
          const rows = sectionGroups[section.key] || [];
          return (
            <section
              key={section.key}
              className="overflow-hidden rounded-2xl bg-slate-900/70 border border-white/10 shadow-xl shadow-black/20"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3.5 bg-slate-900/90 border-b border-white/10">
                <div className="flex items-center gap-2.5">
                  <h2 className="text-base font-semibold text-white">{t(section.labelKey, section.label)}</h2>
                  <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium border ${ROLE_BADGE_CLASSES[section.key] || ''}`}>
                    {rows.length}
                  </span>
                </div>
                {section.key !== 'retailer' && (
                  <button
                    type="button"
                    onClick={() => openCreateForRole(section.key)}
                    disabled={section.key === 'admin' && !isOwner}
                    className={`text-xs font-medium px-3 py-1.5 rounded-lg border transition ${
                      section.key === 'admin' && !isOwner
                        ? 'text-slate-500 border-white/5 cursor-not-allowed'
                        : 'text-slate-200 border-white/15 hover:bg-white/10'
                    }`}
                  >
                    + {t('users.addRoleBtn', 'Add {{role}}', { role: roleLabel(section.key) })}
                  </button>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-900/40 border-b border-white/5">
                    <tr>
                      <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">{t('common.name', 'Name')}</th>
                      <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">{t('users.usernameEmailCol', 'Username / Email')}</th>
                      <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider">{t('common.phone', 'Phone')}</th>
                      <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider text-center">{t('users.role', 'Role')}</th>
                      <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider text-center">{t('users.passwordCol', 'Password')}</th>
                      <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider text-center">{t('common.status', 'Status')}</th>
                      <th className="py-3 px-4 text-xs font-semibold text-slate-400 uppercase tracking-wider text-right">{t('common.actions', 'Actions')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-5 px-4 text-center text-slate-400 text-sm">
                          {searchQuery.trim() ? t('users.noUsersMatchSearch', 'No users match your search in this role.') : t(section.emptyKey, section.emptyText)}
                        </td>
                      </tr>
                    ) : (
                      rows.map((u) => renderUserRow(u, section.key))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          );
        })}
      </div>

      {/* Edit User Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-white/10 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-white">{t('users.editUserTitle', 'Edit User')}</h2>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="text-slate-400 hover:text-white px-2 py-1"
              >
                ✕
              </button>
            </div>
            <p className="text-xs text-slate-400">
              {editingUser.username} ({editingUser.email})
            </p>
            <form onSubmit={handleEditSubmit} className="space-y-3">
              <div>
                <label className="block text-xs text-slate-400 mb-1">{t('common.fullName', 'Full Name')}</label>
                <input
                  value={editForm.full_name}
                  onChange={(e) => setEditForm({ ...editForm, full_name: e.target.value })}
                  required
                  className="w-full bg-slate-800/70 border border-white/10 rounded-lg px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">{t('users.recoveryEmail', 'Recovery Email')}</label>
                <input
                  type="email"
                  value={editForm.email}
                  onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                  required
                  className="w-full bg-slate-800/70 border border-white/10 rounded-lg px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">{t('common.phone', 'Phone')}</label>
                <input
                  value={editForm.phone}
                  onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                  placeholder="09xxxxxxxx"
                  className="w-full bg-slate-800/70 border border-white/10 rounded-lg px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">{t('users.role', 'Role')}</label>
                <select
                  value={editForm.role}
                  onChange={(e) => setEditForm({ ...editForm, role: e.target.value })}
                  disabled={Number(editingUser.user_id) === Number(currentUser?.user_id)}
                  className="w-full bg-slate-800/70 border border-white/10 rounded-lg px-3 py-2 text-sm text-white disabled:opacity-50"
                >
                  {(isOwner || editForm.role === 'admin') && (
                    <option value="admin" className="bg-slate-900">{t('roles.admin', 'Admin')}</option>
                  )}
                  <option value="manager" className="bg-slate-900">{t('roles.manager', 'Manager')}</option>
                  <option value="staff" className="bg-slate-900">{t('roles.staff', 'Staff')}</option>
                  <option value="retailer" className="bg-slate-900">{t('roles.retailer', 'Retailer')}</option>
                  <option value="driver" className="bg-slate-900">{t('roles.driver', 'Driver')}</option>
                </select>
              </div>
              {Number(editingUser.user_id) !== Number(currentUser?.user_id) && (
                <label className="flex items-center gap-2 text-sm text-slate-300 pt-1">
                  <input
                    type="checkbox"
                    checked={editForm.is_active}
                    onChange={(e) => setEditForm({ ...editForm, is_active: e.target.checked })}
                  />
                  {t('users.accountActive', 'Account Active')}
                </label>
              )}
              <div className="flex justify-end gap-3 pt-3">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-4 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 text-sm min-h-[44px]"
                >
                  {t('common.cancel', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-4 py-2 rounded-lg bg-red-500 hover:bg-red-600 text-white keep-white text-sm font-medium min-h-[44px] disabled:opacity-50"
                >
                  {savingEdit ? t('common.saving', 'Saving...') : t('common.saveChanges', 'Save Changes')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-white/10 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-white">{t('users.resetTempPasswordTitle', 'Reset Temporary Password')}</h2>
              <button
                type="button"
                onClick={() => setResetUser(null)}
                className="text-slate-400 hover:text-white px-2 py-1"
              >
                ✕
              </button>
            </div>
            <p className="text-xs text-slate-300">
              {t('users.resetTempPwHint', 'Resetting password for {{name}} ({{identity}}) immediately revokes their active tokens and forces a password change on next login.', {
                name: resetUser.full_name,
                identity: resetUser.username || resetUser.email
              })}
            </p>
            <form onSubmit={handleResetSubmit} className="space-y-4">
              <label className="flex items-center gap-2 text-sm text-slate-200">
                <input
                  type="checkbox"
                  checked={resetAutoTemp}
                  onChange={(e) => setResetAutoTemp(e.target.checked)}
                />
                {t('users.generateRandomTempPw', 'Generate random one-time temporary password')}
              </label>

              {!resetAutoTemp && (
                <div>
                  <label className="block text-xs text-slate-400 mb-1">{t('users.customTempPwLabel', 'Custom Temporary Password (min 8 chars)')}</label>
                  <input
                    type="password"
                    value={resetPasswordInput}
                    onChange={(e) => setResetPasswordInput(e.target.value)}
                    minLength={8}
                    required
                    placeholder={t('users.enterTempPwPlaceholder', 'Enter temporary password')}
                    className="w-full bg-slate-800/70 border border-white/10 rounded-lg px-3 py-2 text-sm text-white"
                  />
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setResetUser(null)}
                  className="px-4 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 text-sm min-h-[44px]"
                >
                  {t('common.cancel', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={savingReset}
                  className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-bold min-h-[44px] disabled:opacity-50"
                >
                  {savingReset ? t('users.resetting', 'Resetting...') : t('users.resetPassword', 'Reset Password')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin Reset Recovery Email Modal */}
      {emailResetUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-white/10 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-white">{t('users.resetRecoveryEmailTitle', 'Reset User Recovery Email')}</h2>
              <button
                type="button"
                onClick={() => setEmailResetUser(null)}
                className="text-slate-400 hover:text-white px-2 py-1"
              >
                ✕
              </button>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              {t('users.resetRecoveryEmailHint', 'Updating recovery email for {{name}} ({{role}}, current: {{email}}). Changing an email always marks the new address unverified and revokes prior pending tokens until the user opens their verification link.', {
                name: emailResetUser.full_name,
                role: roleLabel(emailResetUser.role),
                email: emailResetUser.email
              })}
            </p>
            <form onSubmit={handleEmailResetSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs text-slate-400 mb-1">{t('users.newRecoveryEmail', 'New Recovery Email')} *</label>
                <input
                  type="email"
                  value={emailResetValue}
                  onChange={(e) => setEmailResetValue(e.target.value)}
                  required
                  placeholder="user@beveraflow.com"
                  className="w-full bg-slate-800/70 border border-white/10 rounded-lg px-3 py-2 text-sm text-white"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-200">
                <input
                  type="checkbox"
                  checked={emailSendVerification}
                  onChange={(e) => setEmailSendVerification(e.target.checked)}
                />
                {t('users.sendVerificationLinkNewEmail', 'Send single-use verification link to prove ownership of the new address')}
              </label>
              <div>
                <label className="block text-xs text-slate-400 mb-1">{t('users.reasonAuditOptional', 'Reason / Audit Note (optional)')}</label>
                <input
                  type="text"
                  value={emailResetReason}
                  onChange={(e) => setEmailResetReason(e.target.value)}
                  maxLength={300}
                  placeholder={t('users.emailChangeReasonPlaceholder', 'e.g. Verified employee personal recovery email change')}
                  className="w-full bg-slate-800/70 border border-white/10 rounded-lg px-3 py-2 text-sm text-white"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEmailResetUser(null)}
                  className="px-4 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 text-sm min-h-[44px]"
                >
                  {t('common.cancel', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={savingEmailReset}
                  className="px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white keep-white text-sm font-bold min-h-[44px] disabled:opacity-50"
                >
                  {savingEmailReset ? t('common.updating', 'Updating...') : t('users.updateRecoveryEmail', 'Update Recovery Email')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* User Details Modal */}
      {detailsUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl bg-slate-900 border border-white/10 p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-white">{detailsUser.full_name}</h2>
                <p className="text-xs text-slate-400">
                  {roleLabel(detailsUser.role)} · ID #{detailsUser.user_id}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailsUser(null)}
                className="text-slate-400 hover:text-white px-2 py-1"
              >
                ✕
              </button>
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm bg-slate-950/60 border border-white/10 rounded-xl p-4">
              <div>
                <dt className="text-xs text-slate-400">{t('common.email', 'Email')}</dt>
                <dd className="text-white font-mono text-xs break-all mt-0.5">{detailsUser.email || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-400">{t('users.emailStatus', 'Email Status')}</dt>
                <dd className="text-slate-200 mt-0.5">
                  {detailsUser.email_verified === true ? t('users.verified', 'Verified') : detailsUser.email_verified === false ? t('users.unverified', 'Unverified') : '—'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-400">{t('users.username', 'Username')}</dt>
                <dd className="text-slate-200 font-mono text-xs mt-0.5">{detailsUser.username || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-400">{t('common.phone', 'Phone')}</dt>
                <dd className="text-slate-200 font-mono text-xs mt-0.5">{detailsUser.phone || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-400">{t('users.accountStatus', 'Account Status')}</dt>
                <dd className="text-slate-200 mt-0.5">{detailsUser.is_active ? t('common.active', 'Active') : t('common.inactive', 'Inactive')}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-400">{t('users.passwordState', 'Password State')}</dt>
                <dd className="text-slate-200 mt-0.5">
                  {detailsUser.must_change_password ? t('users.resetRequired', 'Reset Required') : t('common.active', 'Active')}
                </dd>
              </div>
            </dl>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => togglePinUser(detailsUser.user_id)}
                className="px-3.5 py-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-500/30 text-xs font-semibold min-h-[40px]"
              >
                {pinnedSet.has(Number(detailsUser.user_id)) ? t('users.unpinUser', 'Unpin User') : t('users.pinUser', 'Pin User')}
              </button>
              {canManageTarget(detailsUser) && (
                <button
                  type="button"
                  onClick={() => {
                    const target = detailsUser;
                    setDetailsUser(null);
                    openEditModal(target);
                  }}
                  className="px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/15 text-slate-200 text-xs font-semibold min-h-[40px]"
                >
                  {t('common.edit', 'Edit')}
                </button>
              )}
              {canResetUserEmail(detailsUser) && (
                <button
                  type="button"
                  onClick={() => {
                    const target = detailsUser;
                    setDetailsUser(null);
                    openEmailResetModal(target);
                  }}
                  className="px-3.5 py-2 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border border-cyan-500/30 text-xs font-semibold min-h-[40px]"
                >
                  {t('users.resetEmail', 'Reset Email')}
                </button>
              )}
              {detailsUser.email_verified === false && detailsUser.is_active && canResetUserEmail(detailsUser) && (
                <button
                  type="button"
                  onClick={() => handleSendVerification(detailsUser)}
                  disabled={sendingVerifyId === detailsUser.user_id}
                  className="px-3.5 py-2 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 border border-emerald-500/30 text-xs font-semibold min-h-[40px] disabled:opacity-50"
                >
                  {sendingVerifyId === detailsUser.user_id ? t('common.sending', 'Sending...') : t('users.sendVerification', 'Send Verification')}
                </button>
              )}
              {canManageTarget(detailsUser) && (
                <button
                  type="button"
                  onClick={() => {
                    const target = detailsUser;
                    setDetailsUser(null);
                    openResetModal(target);
                  }}
                  className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-white/15 text-xs font-semibold min-h-[40px]"
                >
                  {t('users.tempPasswordBtn', 'Temp Password')}
                </button>
              )}
              {canInitiateRecovery(detailsUser) && (
                <button
                  type="button"
                  onClick={() => {
                    const target = detailsUser;
                    setDetailsUser(null);
                    openRecoveryModal(target);
                  }}
                  className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold min-h-[40px]"
                >
                  {t('users.resetPasswordCodeBtn', 'Reset Password (6-Digit Code)')}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Admin-Managed Password Reset (One-Time 6-Digit Code) Modal */}
      {recoveryTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-white/10 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-white">
                {generatedResetCode ? t('users.oneTime6DigitCodeTitle', 'One-Time 6-Digit Reset Code') : t('users.resetPassword', 'Reset Password')}
              </h2>
              <button
                type="button"
                onClick={closeRecoveryModal}
                className="text-slate-400 hover:text-white px-2 py-1"
              >
                ✕
              </button>
            </div>

            {generatedResetCode ? (
              <div className="space-y-4">
                <div className="rounded-xl bg-amber-500/10 border border-amber-500/35 p-3.5 text-xs text-amber-200 leading-relaxed">
                  <strong>{t('users.securityNoticeLabel', 'Security Notice')}:</strong>{' '}
                  {t('users.oneTimeCodeSecurityNotice', 'This one-time 6-digit reset code is displayed ONLY ONCE and expires in {{mins}} minutes. Share it directly with {{name}} out-of-band (phone or in person). It is never emailed or stored in plaintext.', {
                    mins: generatedResetCode.expiresInMinutes,
                    name: generatedResetCode.targetName
                  })}
                </div>

                <div className="rounded-xl bg-slate-950 border border-white/15 p-4 text-center space-y-2">
                  <div className="text-xs text-slate-400">
                    {t('users.resetCodeFor', 'Reset Code for')} <span className="font-mono text-slate-200">{generatedResetCode.targetEmail}</span>
                  </div>
                  <div
                    data-testid="generated-reset-code"
                    className="text-3xl font-extrabold font-mono tracking-[0.35em] text-emerald-300 select-all"
                  >
                    {generatedResetCode.code}
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyResetCode}
                    className="mt-2 inline-flex items-center px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium text-white transition"
                  >
                    {copiedCode ? t('users.copiedCode', 'Copied Code') : t('users.copyCode', 'Copy Code')}
                  </button>
                </div>

                <p className="text-xs text-slate-400 leading-relaxed">
                  {t('users.tellUserResetSteps', 'Tell the user to open the Reset Password page (/reset-password), enter their email address and this 6-digit code, and choose a new password. Generating a new code invalidates previous unused codes.')}
                </p>

                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={closeRecoveryModal}
                    className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white keep-white text-sm font-bold min-h-[44px]"
                  >
                    {t('users.doneClearCode', 'Done & Clear Code')}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {t('users.generateResetCodeDesc', 'Generate a cryptographically random, single-use 20-minute 6-digit reset code for {{name}} ({{role}}) at {{email}}. Self-service reset emails are disabled; you will give the generated code to the user directly.', {
                    name: recoveryTarget.full_name,
                    role: roleLabel(recoveryTarget.role),
                    email: recoveryTarget.email
                  })}
                </p>
                <form onSubmit={handleInitiateRecoverySubmit} className="space-y-3.5">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">{t('users.auditReasonOptional', 'Audit Reason (optional)')}</label>
                    <input
                      type="text"
                      value={recoveryReason}
                      onChange={(e) => setRecoveryReason(e.target.value)}
                      maxLength={300}
                      placeholder={t('users.recoveryReasonPlaceholder', 'e.g. User verified identity and requested password reset')}
                      className="w-full bg-slate-800/70 border border-white/10 rounded-lg px-3 py-2 text-sm text-white"
                    />
                  </div>
                  <div className="flex justify-end gap-3 pt-2">
                    <button
                      type="button"
                      onClick={closeRecoveryModal}
                      className="px-4 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 text-sm min-h-[44px]"
                    >
                      {t('common.cancel', 'Cancel')}
                    </button>
                    <button
                      type="submit"
                      disabled={sendingRecovery}
                      className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-bold min-h-[44px] disabled:opacity-50"
                    >
                      {sendingRecovery ? t('users.generating', 'Generating...') : t('users.generateResetCodeBtn', 'Generate 6-Digit Reset Code')}
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      )}
    </AdminPageShell>
  );
}
