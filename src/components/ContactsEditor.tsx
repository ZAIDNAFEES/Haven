import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  Edit2,
  MessageSquare,
  Phone,
  Plus,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type { ContactRelation, EmergencyContact } from '../types/pulse';
import { triggerHaptic } from '../utils/haptics';
import { normalizeContacts, validatePhoneNumber } from '../utils/storage';

interface ContactsEditorProps {
  contacts: EmergencyContact[];
  onChange: (nextContacts: EmergencyContact[]) => void;
  showDispatchActions?: boolean;
  emptyText?: string;
}

const RELATIONS: ContactRelation[] = [
  'Mother',
  'Father',
  'Partner',
  'Spouse',
  'Sibling',
  'Child',
  'Friend',
  'Doctor',
  'Other',
];

export const ContactsEditor: React.FC<ContactsEditorProps> = ({
  contacts,
  onChange,
  showDispatchActions = false,
  emptyText = 'No emergency contacts added.',
}) => {
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [relation, setRelation] = useState<string>('Mother');
  const [isPrimary, setIsPrimary] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resetForm = () => {
    setName('');
    setPhone('');
    setRelation('Mother');
    setIsPrimary(false);
    setError(null);
    setShowAddForm(false);
    setEditingId(null);
  };

  const handleOpenAdd = () => {
    setEditingId(null);
    setName('');
    setPhone('');
    setRelation('Mother');
    setIsPrimary(contacts.length === 0);
    setError(null);
    setShowAddForm(true);
  };

  const handleStartEdit = (contact: EmergencyContact) => {
    setShowAddForm(false);
    setEditingId(contact.id);
    setName(contact.name);
    setPhone(contact.phone);
    setRelation(contact.relation || 'Other');
    setIsPrimary(contact.isPrimary);
    setError(null);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setError('Enter the contact’s name');
      return;
    }
    const phoneCheck = validatePhoneNumber(phone);
    if (!phoneCheck.valid) {
      setError(phoneCheck.error);
      return;
    }

    let next: EmergencyContact[];
    if (editingId) {
      next = contacts.map((c) => {
        if (c.id === editingId) {
          return {
            ...c,
            name: cleanName,
            phone: phone.trim(),
            relation,
            isPrimary,
          };
        }
        return isPrimary ? { ...c, isPrimary: false } : c;
      });
    } else {
      const created: EmergencyContact = {
        id: `contact-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        phone: phone.trim(),
        relation,
        isPrimary: isPrimary || contacts.length === 0,
        priority: contacts.length,
      };
      next = contacts.map((c) => (created.isPrimary ? { ...c, isPrimary: false } : c));
      next.push(created);
    }

    triggerHaptic(10);
    onChange(normalizeContacts(next));
    resetForm();
  };

  const handleDelete = (id: string) => {
    triggerHaptic(10);
    const filtered = contacts.filter((c) => c.id !== id);
    onChange(normalizeContacts(filtered));
    if (editingId === id) resetForm();
  };

  const handleSetPrimary = (id: string) => {
    triggerHaptic(10);
    const next = contacts.map((c, idx) => ({
      ...c,
      isPrimary: c.id === id,
      priority: c.id === id ? 0 : idx + 1,
    }));
    onChange(normalizeContacts(next));
  };

  const handleMove = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= contacts.length) return;
    triggerHaptic(8);
    const copy = [...contacts];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    const updated = copy.map((c, idx) => ({
      ...c,
      priority: idx,
      isPrimary: idx === 0,
    }));
    onChange(updated);
  };

  return (
    <div className="space-y-3.5">
      {contacts.length === 0 && !showAddForm && (
        <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-4 text-xs text-[var(--text-secondary)]">
          {emptyText}
        </div>
      )}

      {contacts.length > 0 && (
        <ul className="divide-y divide-[var(--border-subtle)] rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
          {contacts.map((contact, idx) => (
            <li key={contact.id} className="p-3.5 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold text-[var(--text-primary)] truncate">
                      {contact.name}
                    </span>
                    <span className="text-xs text-[var(--text-muted)]">
                      · {contact.relation}
                    </span>
                    {contact.isPrimary && (
                      <span className="text-[11px] font-semibold text-[var(--accent-safety)]">
                        · Primary
                      </span>
                    )}
                  </div>
                  <div className="text-xs font-mono-num text-[var(--text-secondary)] mt-0.5">
                    {contact.phone}
                  </div>
                </div>

                <div className="flex items-center gap-0.5 shrink-0">
                  {!contact.isPrimary && (
                    <button
                      type="button"
                      onClick={() => handleSetPrimary(contact.id)}
                      title="Set as primary contact"
                      aria-label={`Set ${contact.name} as primary contact`}
                      className="min-h-[40px] min-w-[36px] rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--accent-warning)] cursor-pointer"
                    >
                      <Star className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleMove(idx, -1)}
                    disabled={idx === 0}
                    aria-label={`Move ${contact.name} up`}
                    className="min-h-[40px] min-w-[36px] rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleMove(idx, 1)}
                    disabled={idx === contacts.length - 1}
                    aria-label={`Move ${contact.name} down`}
                    className="min-h-[40px] min-w-[36px] rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStartEdit(contact)}
                    aria-label={`Edit ${contact.name}`}
                    className="min-h-[40px] min-w-[36px] rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(contact.id)}
                    aria-label={`Delete ${contact.name}`}
                    className="min-h-[40px] min-w-[36px] rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--accent-emergency)] cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {showDispatchActions && (
                <div className="flex items-center gap-2 pt-0.5">
                  <a
                    href={`tel:${contact.phone.replace(/\s+/g, '')}`}
                    className="btn-compact bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--border-strong)]"
                  >
                    <Phone className="w-3.5 h-3.5 text-[var(--accent-safety)]" />
                    <span>Call</span>
                  </a>
                  <a
                    href={`sms:${contact.phone.replace(/\s+/g, '')}`}
                    className="btn-compact bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--border-strong)]"
                  >
                    <MessageSquare className="w-3.5 h-3.5 text-[var(--accent-medical)]" />
                    <span>Message</span>
                  </a>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {(showAddForm || editingId) && (
        <form
          onSubmit={handleSave}
          className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-strong)] p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[var(--text-primary)]">
              {editingId ? 'Edit Emergency Contact' : 'New Emergency Contact'}
            </span>
            <button
              type="button"
              onClick={resetForm}
              className="min-h-[36px] min-w-[36px] rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              aria-label="Cancel contact form"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                Full Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Contact name"
                maxLength={40}
                className="input-field bg-[var(--bg-card)]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                Phone Number
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 ..."
                maxLength={22}
                className="input-field bg-[var(--bg-card)] font-mono-num"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-[var(--text-secondary)] mb-1">
                Relationship
              </label>
              <select
                value={relation}
                onChange={(e) => setRelation(e.target.value)}
                className="input-field bg-[var(--bg-card)]"
              >
                {RELATIONS.map((rel) => (
                  <option key={rel} value={rel}>
                    {rel}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-[var(--text-primary)] cursor-pointer min-h-[40px]">
            <input
              type="checkbox"
              checked={isPrimary}
              onChange={(e) => setIsPrimary(e.target.checked)}
              className="w-4 h-4 rounded accent-[var(--accent-safety)]"
            />
            <span>Set as primary emergency contact</span>
          </label>

          {error && (
            <p className="text-xs font-medium text-[var(--accent-emergency)]" role="alert">
              {error}
            </p>
          )}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="submit"
              className="btn-primary min-h-[42px] px-4 text-xs"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{editingId ? 'Save Contact' : 'Save Emergency Contact'}</span>
            </button>
            <button
              type="button"
              onClick={resetForm}
              className="btn-compact text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {!showAddForm && !editingId && (
        <button
          type="button"
          onClick={handleOpenAdd}
          className="btn-secondary min-h-[44px] text-xs"
        >
          <Plus className="w-4 h-4 text-[var(--accent-safety)]" />
          <span>Add Emergency Contact</span>
        </button>
      )}
    </div>
  );
};
