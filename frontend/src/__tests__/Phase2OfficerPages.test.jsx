import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/AuthContext';
import OfficerDashboardPage from '../pages/officer/OfficerDashboardPage';
import OfficerDrivesPage from '../pages/officer/OfficerDrivesPage';
import OfficerRoundsPage from '../pages/officer/OfficerRoundsPage';

vi.mock('../api/client', () => ({
  apiRequest: vi.fn(),
  uploadPdfToPresignedUrl: vi.fn(),
}));

import { apiRequest } from '../api/client';

const OFFICER_USER = {
  sub: 'off-1',
  email: 'off@college.edu',
  groups: ['Officer'],
  idToken: 'tok',
};

describe('Phase 2 Officer Portals', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('renders zeroes and explicit empty states on OfficerDashboardPage when DB is empty', async () => {
    apiRequest.mockResolvedValue({
      summary: {
        total_students: 0,
        verified_students: 0,
        verification_queue_count: 0,
        active_drives: 0,
        closed_drives: 0,
        total_applications: 0,
        placed_students: 0,
      },
      conversion_rates: {
        applied_to_selected_pct: 0,
        selected_to_accepted_pct: 0,
      },
      round_wise_rejections: [],
      company_wise_trend: [],
    });

    render(
      <MemoryRouter>
        <AuthProvider initialUser={OFFICER_USER}>
          <OfficerDashboardPage />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText('No rejection data recorded yet.')).toBeInTheDocument();
    expect(screen.getByText('No drive application data yet.')).toBeInTheDocument();
    expect(screen.getAllByText('0.0%').length).toBe(2);
  });

  it('requires confirmation modal to close a PUBLISHED drive on OfficerDrivesPage', async () => {
    const user = userEvent.setup();
    apiRequest.mockImplementation(async (path, opts) => {
      if (path === '/officer/drives') {
        return {
          drives: [
            {
              drive_id: 'd-1',
              company_name: 'Acme Corp',
              role: 'SDE',
              ctc_lpa: 10,
              status: 'PUBLISHED',
              rules: {},
            },
          ],
        };
      }
      if (path === '/officer/custom-fields') return { custom_fields: [] };
      if (path === '/officer/drives/d-1/close' && opts?.method === 'POST') {
        return { drive_id: 'd-1', status: 'CLOSED' };
      }
      return {};
    });

    render(
      <MemoryRouter>
        <AuthProvider initialUser={OFFICER_USER}>
          <OfficerDrivesPage />
        </AuthProvider>
      </MemoryRouter>
    );

    await user.click(await screen.findByRole('button', { name: 'Close Drive' }));
    expect(await screen.findByText('Close Acme Corp?')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Confirm Close Drive' }));

    await waitFor(() => {
      expect(apiRequest).toHaveBeenCalledWith(
        '/officer/drives/d-1/close',
        expect.objectContaining({ method: 'POST' })
      );
    });
  });

  it('displays unknown and not-applied roll numbers after Bulk CSV upload on OfficerRoundsPage', async () => {
    const user = userEvent.setup();
    apiRequest.mockImplementation(async (path, opts) => {
      if (path === '/officer/drives') {
        return {
          drives: [
            { drive_id: 'd-1', company_name: 'Acme Corp', role: 'SDE', status: 'PUBLISHED' },
          ],
        };
      }
      if (path === '/officer/drives/d-1/applications') return { applications: [] };
      if (path === '/officer/drives/d-1/rounds/bulk-csv' && opts?.method === 'POST') {
        return {
          drive_id: 'd-1',
          total_rows: 3,
          updated_count: 1,
          skipped_count: 0,
          unknown_roll_numbers: ['22CSE999'],
          not_applied_roll_numbers: ['22CSE102'],
          invalid_rows: [],
        };
      }
      return {};
    });

    render(
      <MemoryRouter>
        <AuthProvider initialUser={OFFICER_USER}>
          <OfficerRoundsPage />
        </AuthProvider>
      </MemoryRouter>
    );

    const textarea = await screen.findByPlaceholderText('roll_no,round,result,remarks');
    await user.type(textarea, 'roll_no,round,result,remarks\n22CSE101,Test,PASSED,OK');
    await user.click(screen.getByRole('button', { name: /Upload & Process CSV/i }));

    expect(await screen.findByText(/Processed 3 rows: 1 updated/i)).toBeInTheDocument();
    expect(screen.getByText('22CSE999')).toBeInTheDocument();
    expect(screen.getByText('22CSE102')).toBeInTheDocument();
  });

  it('filters drives by status tab on OfficerDrivesPage', async () => {
    const user = userEvent.setup();
    apiRequest.mockImplementation(async (path) => {
      if (path === '/officer/drives') {
        return {
          drives: [
            { drive_id: 'd-1', company_name: 'Draft Co', role: 'SDE', ctc_lpa: 8, status: 'DRAFT', rules: {} },
            { drive_id: 'd-2', company_name: 'Live Co', role: 'SDE', ctc_lpa: 12, status: 'PUBLISHED', rules: {} },
          ],
        };
      }
      if (path === '/officer/custom-fields') return { custom_fields: [] };
      return {};
    });

    render(
      <MemoryRouter>
        <AuthProvider initialUser={OFFICER_USER}>
          <OfficerDrivesPage />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText('Draft Co')).toBeInTheDocument();
    expect(screen.getByText('Live Co')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'PUBLISHED' }));
    expect(screen.queryByText('Draft Co')).not.toBeInTheDocument();
    expect(screen.getByText('Live Co')).toBeInTheDocument();
  });

  it('hides REJECTED applicants under Active Candidates tab on OfficerRoundsPage', async () => {
    const user = userEvent.setup();
    apiRequest.mockImplementation(async (path) => {
      if (path === '/officer/drives') {
        return {
          drives: [
            { drive_id: 'd-1', company_name: 'Acme Corp', role: 'SDE', status: 'PUBLISHED' },
          ],
        };
      }
      if (path === '/officer/drives/d-1/applications') {
        return {
          applications: [
            {
              student_id: 'stu-1',
              status: 'SHORTLISTED',
              current_round: 'OA',
              snapshot: { student: { roll_no: '22CSE101', name: 'Aarav', branch: 'CSE', cgpa: 8.5 } },
            },
            {
              student_id: 'stu-2',
              status: 'REJECTED',
              current_round: 'OA',
              snapshot: { student: { roll_no: '22CSE102', name: 'Vihaan', branch: 'CSE', cgpa: 7.2 } },
            },
          ],
        };
      }
      return {};
    });

    render(
      <MemoryRouter>
        <AuthProvider initialUser={OFFICER_USER}>
          <OfficerRoundsPage />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText('Aarav')).toBeInTheDocument();
    expect(screen.queryByText('Vihaan')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'REJECTED' }));
    expect(screen.getByText('Vihaan')).toBeInTheDocument();
    expect(screen.queryByText('Aarav')).not.toBeInTheDocument();
  });

  it('opens applicant Resume, Snapshot Details modal, and pre-fills active roll numbers on OfficerRoundsPage', async () => {
    const user = userEvent.setup();
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);

    apiRequest.mockImplementation(async (path) => {
      if (path === '/officer/drives') {
        return {
          drives: [
            { drive_id: 'd-1', company_name: 'Acme Corp', role: 'SDE', status: 'PUBLISHED' },
          ],
        };
      }
      if (path === '/officer/drives/d-1/applications') {
        return {
          applications: [
            {
              student_id: 'stu-1',
              status: 'APPLIED',
              current_round: 'Applied',
              round_history: [],
              snapshot: {
                student: {
                  roll_no: '22CSE101',
                  name: 'Aarav',
                  branch: 'CSE',
                  passing_year: 2026,
                  cgpa: 8.5,
                  tenth_pct: 90,
                  twelfth_pct: 88,
                  active_backlogs: 0,
                  custom_attributes: {},
                },
              },
            },
          ],
        };
      }
      if (path === '/officer/students/stu-1/file-url?type=resume') {
        return { download_url: 'https://s3.ap-south-2.amazonaws.com/resume.pdf', expires_in_seconds: 300 };
      }
      return {};
    });

    render(
      <MemoryRouter>
        <AuthProvider initialUser={OFFICER_USER}>
          <OfficerRoundsPage />
        </AuthProvider>
      </MemoryRouter>
    );

    await user.click(await screen.findByRole('button', { name: 'Resume' }));
    await waitFor(() => {
      expect(openSpy).toHaveBeenCalledWith(
        'https://s3.ap-south-2.amazonaws.com/resume.pdf',
        '_blank',
        'noopener,noreferrer'
      );
    });

    await user.click(screen.getByRole('button', { name: 'Details' }));
    expect(await screen.findByText('Student Documents (5-min S3 links)')).toBeInTheDocument();
    expect(screen.getByText('Preview 10th Marksheet')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close applicant details' }));

    await user.click(screen.getByRole('button', { name: /Pre-fill Active Roll Nos/i }));
    const textarea = screen.getByPlaceholderText('roll_no,round,result,remarks');
    expect(textarea).toHaveValue('roll_no,round,result,remarks\n22CSE101,,,');

    openSpy.mockRestore();
  });
});
