import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/AuthContext';
import StudentApplicationsPage from '../pages/student/StudentApplicationsPage';
import StudentDrivesPage from '../pages/student/StudentDrivesPage';

vi.mock('../api/client', () => ({
  apiRequest: vi.fn(),
  uploadPdfToPresignedUrl: vi.fn(),
}));

import { apiRequest } from '../api/client';

const STUDENT_USER = {
  sub: 'stu-1',
  email: 'stu@college.edu',
  groups: ['Student'],
  idToken: 'tok',
};

describe('Phase 2 Student Portals', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('renders empty state on StudentDrivesPage when zero drives are published', async () => {
    apiRequest.mockResolvedValue({ drives: [] });

    render(
      <MemoryRouter>
        <AuthProvider initialUser={STUDENT_USER}>
          <StudentDrivesPage />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(
      await screen.findByText('No placement drives are currently published.')
    ).toBeInTheDocument();
  });

  it('shows INFORMATION_REQUIRED reason and link to /student/profile', async () => {
    apiRequest.mockResolvedValue({
      drives: [
        {
          drive_id: 'd-1',
          company_name: 'Acme Corp',
          role: 'SDE',
          ctc_lpa: 10,
          deadline: '2027-01-15T10:00:00Z',
          rules: {},
          eligibility: {
            status: 'INFORMATION_REQUIRED',
            reasons: ['Missing required profile information: marksheet_s3_key'],
          },
          already_applied: false,
          is_deadline_passed: false,
        },
      ],
    });

    render(
      <MemoryRouter>
        <AuthProvider initialUser={STUDENT_USER}>
          <StudentDrivesPage />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText('INFORMATION_REQUIRED')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Complete your profile' })).toHaveAttribute(
      'href',
      '/student/profile'
    );
    expect(screen.getByRole('button', { name: 'Apply Now' })).toBeDisabled();
  });

  it('shows SUPERSEDED warning when accepting a second offer and requires confirmation on Decline', async () => {
    const user = userEvent.setup();
    apiRequest.mockImplementation(async (path, opts) => {
      if (path === '/student/applications') {
        return {
          applications: [
            {
              drive_id: 'd-old',
              company_name: 'Company A',
              role: 'Analyst',
              ctc_lpa: 6,
              status: 'OFFER_ACCEPTED',
              current_round: 'Final',
              round_history: [],
              applied_at: '2026-09-01T10:00:00Z',
              can_accept_offer: false,
              can_decline_offer: false,
            },
            {
              drive_id: 'd-new',
              company_name: 'Company B',
              role: 'SDE',
              ctc_lpa: 9,
              status: 'SELECTED',
              current_round: 'HR',
              round_history: [],
              applied_at: '2026-09-05T10:00:00Z',
              can_accept_offer: true,
              can_decline_offer: true,
            },
          ],
        };
      }
      if (path === '/student/applications/d-new/decline-offer' && opts?.method === 'POST') {
        return { drive_id: 'd-new', status: 'DECLINED' };
      }
      return {};
    });

    render(
      <MemoryRouter>
        <AuthProvider initialUser={STUDENT_USER}>
          <StudentApplicationsPage />
        </AuthProvider>
      </MemoryRouter>
    );

    await user.click(await screen.findByRole('button', { name: 'Accept Offer' }));
    expect(await screen.findByText(/will mark your previous offer from Company A/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    await user.click(screen.getByRole('button', { name: 'Decline Offer' }));
    await user.click(await screen.findByRole('button', { name: 'Confirm Decline' }));

    await waitFor(() => {
      expect(apiRequest).toHaveBeenCalledWith(
        '/student/applications/d-new/decline-offer',
        expect.objectContaining({ method: 'POST', body: { confirm: true } })
      );
    });
  });

  it('shows View JD PDF only when pdf_s3_key exists and opens presigned URL on click', async () => {
    const user = userEvent.setup();
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);

    apiRequest.mockImplementation(async (path) => {
      if (path === '/student/drives') {
        return {
          drives: [
            {
              drive_id: 'd-with-pdf',
              company_name: 'PDF Corp',
              role: 'SDE',
              ctc_lpa: 12,
              deadline: '2027-01-15T10:00:00Z',
              pdf_s3_key: 'drive-pdfs/abc123.pdf',
              rules: {},
              eligibility: { status: 'ELIGIBLE', reasons: ['Meets all criteria'] },
              already_applied: false,
              is_deadline_passed: false,
            },
            {
              drive_id: 'd-no-pdf',
              company_name: 'Manual Corp',
              role: 'QA',
              ctc_lpa: 7,
              deadline: '2027-01-15T10:00:00Z',
              pdf_s3_key: null,
              rules: {},
              eligibility: { status: 'ELIGIBLE', reasons: ['Meets all criteria'] },
              already_applied: false,
              is_deadline_passed: false,
            },
          ],
        };
      }
      if (path === '/student/drives/d-with-pdf/pdf-url') {
        return {
          download_url: 'https://s3.ap-south-2.amazonaws.com/jd.pdf',
          expires_in_seconds: 300,
        };
      }
      return {};
    });

    render(
      <MemoryRouter>
        <AuthProvider initialUser={STUDENT_USER}>
          <StudentDrivesPage />
        </AuthProvider>
      </MemoryRouter>
    );

    const viewButtons = await screen.findAllByRole('button', { name: 'View JD PDF' });
    expect(viewButtons).toHaveLength(1);

    await user.click(viewButtons[0]);
    await waitFor(() => {
      expect(openSpy).toHaveBeenCalledWith(
        'https://s3.ap-south-2.amazonaws.com/jd.pdf',
        '_blank',
        'noopener,noreferrer'
      );
    });

    openSpy.mockRestore();
  });
});
