import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { clearAllUserData, createEmptyProfile, persistProfile } from '../utils/storage';

describe('PulseID Core Flows — Empty Fresh State, Onboarding, Medical ID, Contacts CRUD, Theme, QR, Backup & Wipe', () => {
  beforeEach(async () => {
    await clearAllUserData();
    localStorage.clear();
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      get: () => true,
    });
  });

  afterEach(() => {
    document.body.style.overflow = '';
    vi.restoreAllMocks();
  });

  it('launches onboarding on fresh install and renders real empty states when skipped', async () => {
    render(<App />);

    expect(await screen.findByText('Welcome to PulseID')).toBeInTheDocument();
    expect(screen.getByText('Step 1 of 5')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Skip setup for now/i }));

    expect(await screen.findByText("Your safety profile isn't set up yet.")).toBeInTheDocument();
    expect(screen.getByText('No emergency contacts added.')).toBeInTheDocument();
    expect(screen.queryByText(/Aarav/i)).not.toBeInTheDocument();
  });

  it('completes 5-step onboarding with optional skipped fields and persists across reload', async () => {
    const { unmount } = render(<App />);

    expect(await screen.findByText('Welcome to PulseID')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Create Medical Profile/i }));

    // Step 2: Fill required name, leave optional fields blank
    expect(screen.getByText('Step 2 of 5')).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('Your full name'), {
      target: { value: 'Neha Verma' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Continue/i }));

    // Step 3: Add real emergency contact
    expect(screen.getByText('Step 3 of 5')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Add Emergency Contact/i }));
    fireEvent.change(screen.getByPlaceholderText('Contact name'), {
      target: { value: 'Sanjay Verma' },
    });
    fireEvent.change(screen.getByPlaceholderText('+91 ...'), {
      target: { value: '+91 99100 22334' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save Emergency Contact/i }));
    expect(screen.getByText('Sanjay Verma')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Continue/i }));

    // Step 4: Permissions
    expect(screen.getByText('Step 4 of 5')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Review Profile/i }));

    // Step 5: Review & Complete
    expect(screen.getByText('Step 5 of 5')).toBeInTheDocument();
    expect(screen.getByText('Neha Verma')).toBeInTheDocument();
    expect(screen.getAllByText('Not provided').length).toBeGreaterThanOrEqual(2);
    fireEvent.click(screen.getByRole('button', { name: /Complete Setup/i }));

    // Home dashboard shows real created profile
    expect(await screen.findByText(/Good (morning|afternoon|evening), Neha/i)).toBeInTheDocument();
    expect(screen.getByText('Neha Verma')).toBeInTheDocument();
    expect(screen.getByText('Sanjay Verma')).toBeInTheDocument();

    // Unmount and re-mount to simulate app reload
    unmount();
    render(<App />);
    expect(await screen.findByText(/Good (morning|afternoon|evening), Neha/i)).toBeInTheDocument();
    expect(screen.getByText('Sanjay Verma')).toBeInTheDocument();
  });

  it('edits Medical Profile, manages Contacts CRUD (add, validate, edit, reorder, delete), toggles theme, and deletes all data', async () => {
    const { unmount } = render(<App />);

    // Skip onboarding first, then create via Medical ID tab
    await screen.findByText('Welcome to PulseID');
    fireEvent.click(screen.getByRole('button', { name: /Skip setup for now/i }));

    await screen.findByText("Your safety profile isn't set up yet.");
    fireEvent.click(screen.getByRole('button', { name: /Create Medical ID/i }));

    fireEvent.change(screen.getByPlaceholderText('Your full name'), {
      target: { value: 'Kiran Deshmukh' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

    expect(await screen.findByRole('heading', { name: 'Kiran Deshmukh' })).toBeInTheDocument();

    // Edit Medical Profile
    fireEvent.click(screen.getByRole('button', { name: /Edit Medical Profile/i }));
    const selects = screen.getAllByRole('combobox');
    fireEvent.change(selects[0], { target: { value: 'O-' } });
    fireEvent.click(screen.getByRole('button', { name: /Save Changes/i }));

    expect(await screen.findByRole('heading', { name: 'Kiran Deshmukh' })).toBeInTheDocument();
    expect(screen.getByText('O-')).toBeInTheDocument();

    // Contacts CRUD inside Medical ID
    fireEvent.click(screen.getByRole('button', { name: /Add Emergency Contact/i }));
    // Test invalid phone validation
    fireEvent.change(screen.getByPlaceholderText('Contact name'), {
      target: { value: 'Dr. Rao' },
    });
    fireEvent.change(screen.getByPlaceholderText('+91 ...'), {
      target: { value: '123' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save Emergency Contact/i }));
    expect(screen.getByText('Enter 7 to 15 digits')).toBeInTheDocument();

    // Save valid 1st contact
    fireEvent.change(screen.getByPlaceholderText('+91 ...'), {
      target: { value: '+91 98220 12345' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save Emergency Contact/i }));
    expect(await screen.findByText('Dr. Rao')).toBeInTheDocument();

    // Add 2nd contact
    fireEvent.click(screen.getByRole('button', { name: /Add Emergency Contact/i }));
    fireEvent.change(screen.getByPlaceholderText('Contact name'), {
      target: { value: 'Asha Deshmukh' },
    });
    fireEvent.change(screen.getByPlaceholderText('+91 ...'), {
      target: { value: '+91 98220 67890' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save Emergency Contact/i }));
    expect(await screen.findByText('Asha Deshmukh')).toBeInTheDocument();

    // Reorder priority: move 2nd contact up
    fireEvent.click(screen.getByRole('button', { name: 'Move Asha Deshmukh up' }));
    await waitFor(() => {
      const items = screen.getAllByRole('listitem');
      expect(items[0]).toHaveTextContent('Asha Deshmukh');
    });

    // Edit 1st contact
    fireEvent.click(screen.getByRole('button', { name: 'Edit Asha Deshmukh' }));
    fireEvent.change(screen.getByDisplayValue('Asha Deshmukh'), {
      target: { value: 'Asha D.' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save Contact' }));
    expect(await screen.findByText('Asha D.')).toBeInTheDocument();

    // Delete Dr. Rao
    fireEvent.click(screen.getByRole('button', { name: 'Delete Dr. Rao' }));
    await waitFor(() => {
      expect(screen.queryByText('Dr. Rao')).not.toBeInTheDocument();
    });

    // Switch to Settings and toggle Theme (Dark -> Light -> persist across reload)
    const settingsButtons = screen.getAllByRole('button', { name: /Settings/i });
    fireEvent.click(settingsButtons[0]);

    expect(await screen.findByText('Appearance')).toBeInTheDocument();
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: /^Light$/i }));
    await waitFor(() => {
      expect(document.documentElement.classList.contains('dark')).toBe(false);
    });

    // Remount app and confirm Light theme + edited profile survived reload
    unmount();
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Kiran Deshmukh' })).toBeInTheDocument();
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(screen.getByText('Asha D.')).toBeInTheDocument();

    // Delete All My Data from Settings
    fireEvent.click(screen.getAllByRole('button', { name: /Settings/i })[0]);
    fireEvent.click(await screen.findByRole('button', { name: /Delete All My Data/i }));
    fireEvent.click(screen.getByRole('button', { name: /Delete Everything/i }));

    expect(await screen.findByText('Welcome to PulseID')).toBeInTheDocument();
  });

  it('supports QR selective privacy toggles, AbortError share handling, and Settings privacy & export UI', async () => {
    const profile = {
      ...createEmptyProfile('Personal'),
      fullName: 'Riya Kapoor',
      bloodGroup: 'AB+' as const,
      allergies: 'Latex sensitivity',
      conditions: 'Migraine',
    };
    await persistProfile(profile);
    localStorage.setItem(
      'pulseid_prefs_v2',
      JSON.stringify({ onboardingCompleted: true, activeProfileId: profile.id, theme: 'dark' })
    );

    render(<App />);
    expect(await screen.findByText('Riya Kapoor')).toBeInTheDocument();

    // Open Medical ID view
    fireEvent.click(screen.getByRole('button', { name: /View Medical ID/i }));
    expect(await screen.findByRole('heading', { name: 'Riya Kapoor' })).toBeInTheDocument();

    // Test AbortError in navigator.share does NOT fall back to downloading a .txt file
    const createObjectUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock');
    const abortErr = new Error('Share canceled');
    abortErr.name = 'AbortError';
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: vi.fn().mockRejectedValue(abortErr),
    });
    fireEvent.click(screen.getByRole('button', { name: /Export Medical ID/i }));
    await waitFor(() => expect(navigator.share).toHaveBeenCalled());
    expect(createObjectUrlSpy).not.toHaveBeenCalled();

    // Open Generate QR modal -> toggle off Allergies -> confirm payload updates & Escape closes modal
    fireEvent.click(screen.getByRole('button', { name: /Generate QR/i }));
    expect(await screen.findByRole('dialog', { name: 'Offline Emergency QR Code' })).toBeInTheDocument();
    expect(screen.getByText(/ALLERGIES: Latex sensitivity/i)).toBeInTheDocument();

    const allergiesCheckbox = screen.getByRole('checkbox', { name: 'Allergies' });
    fireEvent.click(allergiesCheckbox);
    await waitFor(() => {
      expect(screen.queryByText(/ALLERGIES: Latex sensitivity/i)).not.toBeInTheDocument();
    });

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Offline Emergency QR Code' })).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe('');

    // Open Settings -> check Privacy Policy modal & Escape dismissal
    fireEvent.click(screen.getAllByRole('button', { name: /Settings/i })[0]);
    fireEvent.click(await screen.findByRole('button', { name: /^Read$/i }));
    expect(screen.getByRole('dialog', { name: 'PulseID Privacy Policy' })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'PulseID Privacy Policy' })).not.toBeInTheDocument();

    // Click Export Data button cleanly
    fireEvent.click(screen.getByRole('button', { name: /Export Data/i }));
    expect(createObjectUrlSpy).toHaveBeenCalled();
  });
});

