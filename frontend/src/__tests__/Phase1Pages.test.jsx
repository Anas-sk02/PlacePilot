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

import { apiRequest, uploadPdfToPresignedUrl } from '../api/client';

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

  it('supports required marksheet/resume plus optional 10th and 12th marksheet PDF uploads', async () => {
    const user = userEvent.setup();
    uploadPdfToPresignedUrl.mockResolvedValue(undefined);

    apiRequest.mockImplementation(async (path, opts) => {
      if (path === '/me' && (!opts?.method || opts.method === 'GET')) {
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
            tenth_marksheet_s3_key: null,
            twelfth_marksheet_s3_key: null,
            custom_attributes: {},
            verification_status: 'PENDING',
            placed_status: false,
          },
          custom_fields: [],
        };
      }
      if (path === '/me/upload-url') {
        return {
          upload_url: `https://bucket.s3.ap-south-2.amazonaws.com/${opts.body.file_type}.pdf`,
          s3_key:
            opts.body.file_type === 'tenth_marksheet'
              ? 'tenth-marksheets/stu-1/t10.pdf'
              : 'twelfth-marksheets/stu-1/t12.pdf',
          expires_in_seconds: 300,
        };
      }
      if (path === '/me' && opts?.method === 'PUT') {
        return { profile: { ...opts.body, email: 'stu@college.edu', roll_no: '22CSE104', verification_status: 'PENDING' }, verification_reset: false };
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

    expect(await screen.findByText('College / Latest Marksheet PDF')).toBeInTheDocument();
    expect(screen.getByText('Resume PDF')).toBeInTheDocument();
    expect(screen.getByText('10th Marksheet PDF')).toBeInTheDocument();
    expect(screen.getByText('12th Marksheet PDF')).toBeInTheDocument();

    const pdf10 = new File(['%PDF-1.4 10th'], 'tenth.pdf', { type: 'application/pdf' });
    await user.upload(screen.getByLabelText('Upload 10th Marksheet PDF'), pdf10);

    expect(await screen.findByText(/New 10th Marksheet PDF uploaded/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save profile' }));

    await waitFor(() => {
      expect(apiRequest).toHaveBeenCalledWith(
        '/me',
        expect.objectContaining({
          method: 'PUT',
          body: expect.objectContaining({
            tenth_marksheet_s3_key: 'tenth-marksheets/stu-1/t10.pdf',
            twelfth_marksheet_s3_key: null,
          }),
        })
      );
    });
  });
});
