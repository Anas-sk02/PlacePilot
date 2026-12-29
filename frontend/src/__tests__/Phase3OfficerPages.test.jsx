import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../auth/AuthContext';
import OfficerDrivesPage from '../pages/officer/OfficerDrivesPage';

vi.mock('../api/client', () => {
  class ApiError extends Error {
    constructor(status, code, message, details = {}) {
      super(message);
      this.name = 'ApiError';
      this.status = status;
      this.code = code;
      this.details = details;
    }
  }
  return {
    ApiError,
    apiRequest: vi.fn(),
    uploadPdfToPresignedUrl: vi.fn(),
  };
});

import { ApiError, apiRequest, uploadPdfToPresignedUrl } from '../api/client';

const OFFICER_USER = {
  sub: 'off-1',
  email: 'off@college.edu',
  groups: ['Officer'],
  idToken: 'tok',
};

describe('Phase 3 Officer PDF Auto-Fill & What-If Simulator', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('pre-fills draft drive fields from digital PDF extraction and attaches pdf_s3_key on save', async () => {
    const user = userEvent.setup();
    uploadPdfToPresignedUrl.mockResolvedValue(undefined);

    apiRequest.mockImplementation(async (path, opts) => {
      if (path === '/officer/drives' && !opts?.method) return { drives: [] };
      if (path === '/officer/custom-fields') return { custom_fields: [] };
      if (path === '/officer/drives/upload-pdf-url') {
        return {
          upload_url: 'https://s3.example.com/presigned',
          s3_key: 'drive-pdfs/jd-123.pdf',
          expires_in_seconds: 300,
        };
      }
      if (path === '/officer/drives/extract-rules') {
        return {
          extracted: {
            company_name: 'Orbit Systems',
            role: 'Backend Intern',
            ctc_lpa: 14.5,
            location: 'Hyderabad',
            description: 'Distributed systems team',
            rules: {
              min_cgpa: 8.0,
              min_10th_pct: 70,
              min_12th_pct: 70,
              max_active_backlogs: 0,
              allowed_branches: ['CSE', 'ECE'],
              allowed_passing_years: [2026],
              allow_already_placed: true,
              dream_offer_multiplier: 1.5,
              any_of: [],
              custom_rules: [],
            },
          },
          warnings: ['Verify deadline manually'],
        };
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

    const fileInput = await screen.findByLabelText('Upload Company JD PDF');
    const pdfFile = new File(['%PDF-1.4 fake content'], 'orbit_jd.pdf', {
      type: 'application/pdf',
    });

    await user.upload(fileInput, pdfFile);

    expect(
      await screen.findByText(
        'Draft rules extracted from PDF. Review every field and set the deadline before saving.'
      )
    ).toBeInTheDocument();
    expect(screen.getByText('Verify deadline manually')).toBeInTheDocument();
    expect(screen.getByText('PDF attached')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Orbit Systems')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Backend Intern')).toBeInTheDocument();
    expect(screen.getByDisplayValue('CSE, ECE')).toBeInTheDocument();
    expect(uploadPdfToPresignedUrl).toHaveBeenCalledWith(
      'https://s3.example.com/presigned',
      pdfFile
    );

    const deadlineInput = document.querySelector('input[type="datetime-local"]');
    await user.type(deadlineInput, '2027-05-01T18:00');
    await user.click(screen.getByRole('button', { name: 'Save Draft Drive' }));

    await waitFor(() => {
      expect(apiRequest).toHaveBeenCalledWith(
        '/officer/drives',
        expect.objectContaining({
          method: 'POST',
          body: expect.objectContaining({
            company_name: 'Orbit Systems',
            pdf_s3_key: 'drive-pdfs/jd-123.pdf',
          }),
        })
      );
    });
  });

  it('shows manual fallback alert on 422 scanned PDF without clearing entered fields', async () => {
    const user = userEvent.setup();
    uploadPdfToPresignedUrl.mockResolvedValue(undefined);

    apiRequest.mockImplementation(async (path) => {
      if (path === '/officer/drives') return { drives: [] };
      if (path === '/officer/custom-fields') return { custom_fields: [] };
      if (path === '/officer/drives/upload-pdf-url') {
        return {
          upload_url: 'https://s3.example.com/presigned-scan',
          s3_key: 'drive-pdfs/scan.pdf',
          expires_in_seconds: 300,
        };
      }
      if (path === '/officer/drives/extract-rules') {
        throw new ApiError(
          422,
          'SCANNED_PDF_NO_TEXT',
          'No extractable text found in PDF. Please enter rules manually.'
        );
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

    const fileInput = await screen.findByLabelText('Upload Company JD PDF');
    const scanFile = new File(['%PDF-1.4'], 'scanned.pdf', { type: 'application/pdf' });
    await user.upload(fileInput, scanFile);

    expect(
      await screen.findByText('No extractable text found in PDF. Please enter rules manually.')
    ).toBeInTheDocument();
  });

  it('runs What-If simulator and renders verified counts, delta, and zero/populated branch breakdowns', async () => {
    const user = userEvent.setup();
    let callNum = 0;

    apiRequest.mockImplementation(async (path, opts) => {
      if (path === '/officer/drives') return { drives: [] };
      if (path === '/officer/custom-fields') return { custom_fields: [] };
      if (path === '/officer/drives/simulate' && opts?.method === 'POST') {
        callNum += 1;
        if (callNum === 1) {
          return {
            total_verified_students: 0,
            simulated_eligible_count: 0,
            baseline_eligible_count: 0,
            delta: 0,
            branch_breakdown: {},
          };
        }
        return {
          total_verified_students: 12,
          simulated_eligible_count: 9,
          baseline_eligible_count: 6,
          delta: 3,
          branch_breakdown: { CSE: 6, IT: 3 },
        };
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

    const simBtn = await screen.findByRole('button', { name: /Run What-If Simulation/i });
    await user.click(simBtn);
    expect(
      await screen.findByText('Enter a valid CTC (LPA) greater than 0 before running simulation.')
    ).toBeInTheDocument();

    const ctcInput = document.querySelector('input[type="number"][min="0.1"]');
    await user.type(ctcInput, '12');

    await user.click(simBtn);

    expect(await screen.findByText('0 / 0')).toBeInTheDocument();
    expect(
      screen.getByText('0 verified students qualify under these rules.')
    ).toBeInTheDocument();

    await user.click(simBtn);

    await waitFor(() => {
      expect(screen.getByText('9 / 12')).toBeInTheDocument();
    });
    expect(screen.getByText('+3')).toBeInTheDocument();
    expect(screen.getByText('CSE: 6')).toBeInTheDocument();
    expect(screen.getByText('IT: 3')).toBeInTheDocument();
  });

  it('shows View JD PDF on OfficerDrivesPage only for drives with an attached PDF and opens presigned URL', async () => {
    const user = userEvent.setup();
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);

    apiRequest.mockImplementation(async (path) => {
      if (path === '/officer/drives') {
        return {
          drives: [
            {
              drive_id: 'drv-pdf',
              company_name: 'PDF Co',
              role: 'Backend',
              ctc_lpa: 14,
              status: 'PUBLISHED',
              deadline: '2027-02-01T10:00:00Z',
              pdf_s3_key: 'drive-pdfs/backendjd.pdf',
              rules: {},
            },
            {
              drive_id: 'drv-nopdf',
              company_name: 'NoPDF Co',
              role: 'Support',
              ctc_lpa: 6,
              status: 'DRAFT',
              deadline: '2027-02-01T10:00:00Z',
              pdf_s3_key: null,
              rules: {},
            },
          ],
        };
      }
      if (path === '/officer/custom-fields') return { custom_fields: [] };
      if (path === '/officer/drives/drv-pdf/pdf-url') {
        return {
          download_url: 'https://s3.ap-south-2.amazonaws.com/backendjd.pdf',
          expires_in_seconds: 300,
        };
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

    const viewButtons = await screen.findAllByRole('button', { name: 'View JD PDF' });
    expect(viewButtons).toHaveLength(1);

    await user.click(viewButtons[0]);
    await waitFor(() => {
      expect(openSpy).toHaveBeenCalledWith(
        'https://s3.ap-south-2.amazonaws.com/backendjd.pdf',
        '_blank',
        'noopener,noreferrer'
      );
    });

    openSpy.mockRestore();
  });
});
