import React, { useState } from "react";
import { X, Sparkles, AlertCircle } from "lucide-react";
import { fetchJobPost, parseJobText } from "../../services/jobPostService";

interface PasteJobLinkModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImport: (data: { company: string; role: string; jobDescription: string }) => void;
}

export const PasteJobLinkModal: React.FC<PasteJobLinkModalProps> = ({
  isOpen,
  onClose,
  onImport
}) => {
  const [inputValue, setInputValue] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  if (!isOpen) return null;

  const handleImport = async () => {
    const text = inputValue.trim();
    if (text.length < 5) {
      setErrorMsg("Please paste a valid job URL or job post description.");
      return;
    }

    setIsProcessing(true);
    setErrorMsg("");
    try {
      onImport(/^https?:\/\/\S+$/i.test(text) ? await fetchJobPost(text) : parseJobText(text));
      setInputValue("");
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || "Could not import that job post.");
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="parakeet-modal-backdrop" onClick={onClose}>
      <div className="parakeet-popover-card" onClick={(e) => e.stopPropagation()}>
        <div className="popover-header">
          <div className="popover-title-row">
            <Sparkles size={18} className="text-emerald" />
            <h3>Import Job Post Details</h3>
          </div>
          <button className="btn-close-popover" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <p className="popover-subtitle">
          Paste a Greenhouse or Lever job link, or the full text of any other job post. Check the details before you save.
        </p>

        <div className="popover-input-wrap">
          <textarea
            className="popover-textarea"
            placeholder="Paste a Greenhouse or Lever link, or the job posting text..."
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            rows={5}
            autoFocus
          />
        </div>

        {errorMsg && (
          <div className="popover-error">
            <AlertCircle size={14} />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="popover-actions">
          <button className="btn-popover-cancel" onClick={onClose}>
            Cancel
          </button>
          <button
            className="btn-popover-submit"
            onClick={handleImport}
            disabled={isProcessing}
          >
            {isProcessing ? "Importing..." : "Import Details"}
          </button>
        </div>
      </div>
    </div>
  );
};
