import React, { useEffect, useRef, useState } from "react";
import { X, Upload, FileText, CheckCircle2, Trash2 } from "lucide-react";
import type { CandidateProfile } from "../types";
import { ResumeParser } from "../services/resumeParser";
import { EMPTY_PROFILE } from "../hooks/useProfile";
import { SessionService, type ResumeOption } from "../services/sessionService";

interface Props {
  profile: CandidateProfile;
  onSaveProfile: (profile: CandidateProfile) => void;
  showToast: (text: string, type: "info" | "success" | "error") => void;
}

export const ResumeModal: React.FC<Props & { isOpen: boolean; onClose: () => void }> = ({ isOpen, onClose, ...props }) =>
  isOpen ? (
    <div className="modal-overlay">
      <div className="modal-card resume-modal-card" role="dialog" aria-modal="true" aria-label="Resumes">
        <button className="btn-close-modal" onClick={onClose} aria-label="Close">
          <X size={18} />
        </button>
        <ResumesPage {...props} />
      </div>
    </div>
  ) : null;

export const ResumesPage: React.FC<Props> = ({ profile, onSaveProfile, showToast }) => {
  const [resumes, setResumes] = useState<ResumeOption[]>(() => SessionService.getAvailableResumes());
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeName = profile.resumeText ? SessionService.profileResumeName(profile).toLowerCase() : null;

  // Resumes can also be added from the Create Session window
  useEffect(() => {
    const refresh = () => setResumes(SessionService.getAvailableResumes());
    window.addEventListener("stealthai_resumes_updated", refresh);
    return () => window.removeEventListener("stealthai_resumes_updated", refresh);
  }, []);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;

    setIsUploading(true);
    try {
      const { profile: parsed, rawText } = await ResumeParser.parseFile(file);
      onSaveProfile(parsed);
      SessionService.addResume({
        name: file.name,
        size: `${Math.max(1, Math.round(file.size / 1024))} KB`,
        text: rawText
      });
      showToast(`Now using ${file.name} for your answers.`, "success");
    } catch (err: any) {
      showToast(err.message || "Couldn't read this file.", "error");
    } finally {
      setIsUploading(false);
      // Lets the same file be chosen again
      input.value = "";
    }
  };

  const handleUse = (resume: ResumeOption) => {
    if (!resume.text) {
      showToast(`The text of ${resume.name} wasn't saved. Upload it again to use it.`, "error");
      return;
    }
    onSaveProfile(ResumeParser.analyzeResumeText(resume.text, resume.name));
    showToast(`Now using ${resume.name} for your answers.`, "success");
  };

  const handleDelete = (resume: ResumeOption) => {
    if (!window.confirm(`Delete ${resume.name}? This can't be undone.`)) return;
    SessionService.deleteResume(resume.name);
    if (resume.name.toLowerCase() === activeName) onSaveProfile(EMPTY_PROFILE);
    showToast(`Deleted ${resume.name}.`, "info");
  };

  return (
    <div className="resumes-view">
      <header className="resumes-header">
        <h1 className="dashboard-page-title">Resumes</h1>
        <button className="resumes-upload" disabled={isUploading} onClick={() => fileInputRef.current?.click()}>
          <Upload size={16} />
          {isUploading ? "Uploading…" : "Upload resume"}
        </button>
        <input ref={fileInputRef} type="file" accept=".pdf,.txt,.md,.json" onChange={handleUpload} hidden />
      </header>

      {resumes.length === 0 ? (
        <p className="resumes-empty">No resumes yet. Upload a PDF to get started.</p>
      ) : (
        <ul className="resumes-list">
          {resumes.map((resume) => {
            const inUse = resume.name.toLowerCase() === activeName;
            return (
              <li key={resume.name} className={inUse ? "in-use" : undefined}>
                <button
                  className="resume-select"
                  aria-pressed={inUse}
                  aria-label={inUse ? `${resume.name}, in use` : `Use ${resume.name}`}
                  onClick={() => !inUse && handleUse(resume)}
                >
                  <FileText size={18} />
                  <span className="resume-name" title={resume.name}>{resume.name}</span>
                  {inUse ? (
                    <span className="resume-status"><CheckCircle2 size={15} /> In use</span>
                  ) : (
                    <span className="resume-hint">Use</span>
                  )}
                </button>
                <button className="resume-delete" aria-label={`Delete ${resume.name}`} title="Delete" onClick={() => handleDelete(resume)}>
                  <Trash2 size={16} />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
