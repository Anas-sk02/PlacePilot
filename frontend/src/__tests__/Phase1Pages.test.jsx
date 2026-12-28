import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/AuthContext';
import OfficerStudentsPage from '../pages/officer/OfficerStudentsPage';
import StudentProfilePage from '../pages/student/StudentProfilePage';

vi.mock('../api/client', () => ({
  apiRequest: vi.fn(),
  uploadPdfToPresignedUrl: vi.fn(),
}));

import { apiRequest } from '../api/client';

describe('Phase 1 UI & No Fake Data Checks', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('renders empty state cleanly on Officer verification queue when API returns zero students', async () => {
    apiRequest.mockImplementation(async (path) => {
      if (path.startsWith('/officer/students')) return { students: [] };
      if (path === '/officer/custom-fields') return { custom_fields: [] };
      return {};
    });

    render(
      <MemoryRouter>
        <AuthProvider initialUser={{ sub: 'off-1', email: 'off@college.edu', groups: ['Officer'], idToken: 'tok' }}>
          <OfficerStudentsPage />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText('No students in PENDING queue.')).toBeInTheDocument();
  });

  it('requires non-empty remarks when Officer clicks Reject', async () => {
    const user = userEvent.setup();
    apiRequest.mockImplementation(async (path) => {
      if (path.startsWith('/officer/students')) {
        return {
          students: [
            {
              student_id: 'stu-1',
              email: 'stu@college.edu',
              name: 'Rohan',
              roll_no: '22CSE101',
              branch: 'CSE',
              passing_year: 2026,
              cgpa: 8.1,
              active_backlogs: 0,
              verification_status: 'PENDING',
              custom_attributes: {},
            },
          ],
        };
      }
      if (path === '/officer/custom-fields') return { custom_fields: [] };
      return {};
    });

    render(
      <MemoryRouter>
        <AuthProvider initialUser={{ sub: 'off-1', email: 'off@college.edu', groups: ['Officer'], idToken: 'tok' }}>
          <OfficerStudentsPage />
        </AuthProvider>
      </MemoryRouter>
    );

    await user.click(await screen.findByRole('button', { name: 'Inspect' }));
    await user.click(screen.getByRole('button', { name: 'Reject' }));

    expect(
      screen.getByText('Remarks are required when rejecting a student profile.')
    ).toBeInTheDocument();
  });

  it('locks roll_no once set and warns verified students before resetting verification on CGPA edit', async () => {
    const user = userEvent.setup();
    apiRequest.mockImplementation(async (path) => {
      if (path === '/me') {
        return {
          profile: {
            student_id: 'stu-1',
            email: 'stu@college.edu',
            name: 'Aarav',
            roll_no: '22CSE104',
            branch: 'CSE',
            passing_year: 2026,
            cgpa: 8.2,
            tenth_pct: 90,
            twelfth_pct: 88,
            active_backlogs: 0,
            resume_s3_key: 'resumes/stu-1/r1.pdf',
            marksheet_s3_key: 'marksheets/stu-1/m1.pdf',
            custom_attributes: {},
            verification_status: 'VERIFIED',
            placed_status: false,
          },
          custom_fields: [],
        };
      }
      return {};
    });

    render(
      <MemoryRouter>
        <AuthProvider initialUser={{ sub: 'stu-1', email: 'stu@college.edu', groups: ['Student'], idToken: 'tok' }}>
          <StudentProfilePage />
        </AuthProvider>
      </MemoryRouter>
    );

    const rollInput = await screen.findByLabelText(/Roll number/i);
    expect(rollInput).toBeDisabled();

    const cgpaInput = screen.getByLabelText(/CGPA/i);
    await user.clear(cgpaInput);
    await user.type(cgpaInput, '8.5');

    await waitFor(() => {
      expect(
        screen.getByText(
          'Saving these academic or marksheet changes will reset your verification status to PENDING.'
        )
      ).toBeInTheDocument();
    });
  });

  it('allows Officer to create a required custom field from the Custom Fields panel', async () => {
    const user = userEvent.setup();
    apiRequest.mockImplementation(async (path, opts) => {
      if (path.startsWith('/officer/students')) return { students: [] };
      if (path === '/officer/custom-fields' && (!opts?.method || opts.method === 'GET')) {
        return { custom_fields: [] };
      }
      if (path === '/officer/custom-fields' && opts?.method === 'POST') {
        return { custom_field: opts.body };
      }
      return {};
    });

    render(
      <MemoryRouter>
        <AuthProvider initialUser={{ sub: 'off-1', email: 'off@college.edu', groups: ['Officer'], idToken: 'tok' }}>
          <OfficerStudentsPage />
        </AuthProvider>
      </MemoryRouter>
    );

    await user.click(await screen.findByRole('button', { name: /Custom Fields/i }));
    await user.type(screen.getByPlaceholderText(/field_key/i), 'gap_years');
    await user.type(screen.getByPlaceholderText(/Display label/i), 'Gap Years');
    await user.click(screen.getByLabelText(/Required/i));
    await user.click(screen.getByRole('button', { name: /Add Field/i }));

    await waitFor(() => {
      expect(apiRequest).toHaveBeenCalledWith(
        '/officer/custom-fields',
        expect.objectContaining({
          method: 'POST',
          body: {
            field_key: 'gap_years',
            label: 'Gap Years',
            field_type: 'number',
            required: true,
          },
        })
      );
    });
  });
});
