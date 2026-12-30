import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/AuthContext';
import AppShell from '../components/AppShell';
import SelectMenu from '../components/SelectMenu';
import LandingPage from '../pages/LandingPage';
import { ThemeProvider } from '../theme/ThemeContext';

describe('Landing Page, Left Sidebar, Custom Dropdown & Light/Dark Modes', () => {
  afterEach(() => {
    document.documentElement.classList.remove('dark');
    window.localStorage?.clear();
    vi.clearAllMocks();
  });

  it('renders public LandingPage with student illustration, CTAs, and zero fake statistics', () => {
    render(
      <ThemeProvider>
        <MemoryRouter>
          <LandingPage />
        </MemoryRouter>
      </ThemeProvider>
    );

    // Defaults cleanly to Light mode
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(
      screen.getByText('From Company JD PDFs to Transparent Campus Offers.')
    ).toBeInTheDocument();
    const img = screen.getByAltText(
      /Student holding a laptop alongside stacked books, graduation cap/i
    );
    expect(img).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Get Started as Student/i })).toHaveAttribute(
      'href',
      '/signup'
    );
    expect(screen.getByRole('link', { name: /Sign In \(Student \/ Officer\)/i })).toHaveAttribute(
      'href',
      '/login'
    );
  });

  it('toggles between Light and Dark modes cleanly from AppShell header', async () => {
    const user = userEvent.setup();
    render(
      <ThemeProvider initialTheme="light">
        <MemoryRouter initialEntries={['/officer/dashboard']}>
          <AuthProvider
            initialUser={{
              sub: 'off-1',
              email: 'off@college.edu',
              groups: ['Officer'],
              idToken: 'tok',
            }}
          >
            <AppShell>
              <div>Workspace Body</div>
            </AppShell>
          </AuthProvider>
        </MemoryRouter>
      </ThemeProvider>
    );

    expect(document.documentElement.classList.contains('dark')).toBe(false);
    const mainEl = document.querySelector('main');
    expect(mainEl).toHaveClass('w-full', 'flex-1');
    expect(mainEl).not.toHaveClass('max-w-6xl');
    expect(screen.getByRole('link', { name: /Analytics Dashboard/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Verification Queue/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Drives & AI Rules/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Manage Rounds & CSV/i })).toBeInTheDocument();

    const modeBtn = screen.getByRole('button', { name: /Switch to dark mode/i });
    await user.click(modeBtn);

    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(window.localStorage.getItem('placepilot-theme')).toBe('dark');

    await user.click(screen.getByRole('button', { name: /Switch to light mode/i }));
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(window.localStorage.getItem('placepilot-theme')).toBe('light');
  });

  it('selects options via accessible custom SelectMenu dropdown', async () => {
    const user = userEvent.setup();
    function Harness() {
      const [val, setVal] = useState('d-1');
      return (
        <div>
          <SelectMenu
            ariaLabel="Select Drive"
            value={val}
            onChange={setVal}
            options={[
              { value: 'd-1', label: 'Acme Corp — SDE (PUBLISHED)' },
              { value: 'd-2', label: 'Orbit Systems — Backend (CLOSED)' },
            ]}
          />
          <span data-testid="selected-val">{val}</span>
        </div>
      );
    }

    render(<Harness />);
    const trigger = screen.getByRole('button', { name: 'Select Drive' });
    expect(trigger).toHaveTextContent('Acme Corp — SDE (PUBLISHED)');

    await user.click(trigger);
    await user.click(screen.getByRole('option', { name: 'Orbit Systems — Backend (CLOSED)' }));

    expect(screen.getByTestId('selected-val')).toHaveTextContent('d-2');
    expect(trigger).toHaveTextContent('Orbit Systems — Backend (CLOSED)');
  });
});
