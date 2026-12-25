import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { PasteJobLinkModal } from "../../components/ParakeetDashboard/PasteJobLinkModal";

describe("<PasteJobLinkModal />", () => {
  afterEach(() => vi.unstubAllGlobals());

  const setup = () => {
    const onImport = vi.fn();
    const onClose = vi.fn();
    render(<PasteJobLinkModal isOpen onClose={onClose} onImport={onImport} />);
    return {
      onImport,
      onClose,
      submit: (text: string) => {
        fireEvent.change(screen.getByRole("textbox"), { target: { value: text } });
        fireEvent.click(screen.getByRole("button", { name: "Import Details" }));
      }
    };
  };

  it("imports pasted text and closes", async () => {
    const { onImport, onClose, submit } = setup();
    submit("Data Engineer at Acme");
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onImport).toHaveBeenCalledWith(expect.objectContaining({ company: "Acme", role: "Data Engineer" }));
  });

  it("stays open and explains when a link cannot be imported", async () => {
    const { onImport, onClose, submit } = setup();
    submit("https://www.linkedin.com/jobs/view/1");
    expect(await screen.findByText(/can't be imported/)).toBeInTheDocument();
    expect(onImport).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("rejects empty input", () => {
    const { submit } = setup();
    submit("hi");
    expect(screen.getByText(/Please paste a valid job URL/)).toBeInTheDocument();
  });
});
