"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react";
import { CloseIcon, SpinnerIcon, NavIcon } from "@/components/shell/ShellIcons";
import {
  ALLOWED_UPLOAD_MIME_TYPES,
  formatFileSize,
  uploadFileViaProxy,
  validateUploadFile,
  type FileUploadPurpose,
  type UploadedFileMetadata,
} from "@/lib/files/validation";
import { en } from "@/messages/en";
import { CameraIcon, FileDocumentIcon } from "./UiIcons";

export interface FileUploadProps {
  purpose: FileUploadPurpose;
  label?: string;
  hint?: string;
  disabled?: boolean;
  allowCamera?: boolean;
  autoUpload?: boolean;
  onFileSelected?: (file: File | null) => void;
  onUploaded?: (result: UploadedFileMetadata) => void;
  onError?: (message: string) => void;
  uploadHandler?: (
    file: File,
    purpose: FileUploadPurpose,
  ) => Promise<UploadedFileMetadata>;
  className?: string;
}

const IMAGE_ACCEPT = "image/jpeg,image/png,image/webp";
const ALL_ACCEPT = ALLOWED_UPLOAD_MIME_TYPES.join(",");

export function FileUpload({
  purpose,
  label,
  hint = en.ui.fileUpload.dropzoneHint,
  disabled = false,
  allowCamera = true,
  autoUpload = false,
  onFileSelected,
  onUploaded,
  onError,
  uploadHandler = uploadFileViaProxy,
  className = "",
}: FileUploadProps) {
  const inputId = useId();
  const cameraInputId = useId();
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [uploadedFile, setUploadedFile] = useState<UploadedFileMetadata | null>(
    null,
  );

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  async function performUpload(fileToUpload: File) {
    setIsUploading(true);
    setErrorMessage(null);
    try {
      const metadata = await uploadHandler(fileToUpload, purpose);
      setUploadedFile(metadata);
      onUploaded?.(metadata);
    } catch (error) {
      const message =
        error instanceof Error && error.message.trim().length > 0
          ? error.message
          : en.ui.fileUpload.uploadFailedError;
      setErrorMessage(message);
      onError?.(message);
    } finally {
      setIsUploading(false);
    }
  }

  function processPickedFile(file: File | undefined) {
    if (!file || disabled || isUploading) {
      return;
    }

    const validation = validateUploadFile(file);
    if (!validation.valid) {
      setSelectedFile(null);
      setPreviewUrl(null);
      setUploadedFile(null);
      setErrorMessage(validation.error);
      onFileSelected?.(null);
      onError?.(validation.error);
      return;
    }

    const nextPreview =
      validation.mimeType.startsWith("image/") &&
      typeof URL.createObjectURL === "function"
        ? URL.createObjectURL(file)
        : null;

    setErrorMessage(null);
    setUploadedFile(null);
    setPreviewUrl(nextPreview);
    setSelectedFile(file);
    onFileSelected?.(file);

    if (autoUpload) {
      void performUpload(file);
    }
  }

  function handleInputChange(event: ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files?.[0];
    processPickedFile(picked);
    event.target.value = "";
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
    if (disabled || isUploading) {
      return;
    }
    const dropped = event.dataTransfer.files?.[0];
    processPickedFile(dropped);
  }

  function handleClear() {
    setSelectedFile(null);
    setPreviewUrl(null);
    setUploadedFile(null);
    setErrorMessage(null);
    onFileSelected?.(null);
  }

  const cameraFacing = purpose === "avatar" ? "user" : "environment";

  return (
    <div className={`space-y-3 ${className}`}>
      {label ? (
        <label
          htmlFor={inputId}
          className="block text-sm font-medium text-[var(--gms-text-primary)]"
        >
          {label}
        </label>
      ) : null}

      <div
        onDragOver={(event) => {
          event.preventDefault();
          if (!disabled && !isUploading) {
            setIsDragging(true);
          }
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`rounded-2xl border border-dashed p-5 text-center transition ${
          isDragging
            ? "border-[var(--gms-brand-primary)] bg-[var(--gms-brand-primary-soft)]"
            : "border-[var(--gms-border-strong)] bg-[var(--gms-bg-surface-muted)]"
        } ${disabled ? "opacity-60" : ""}`}
      >
        <input
          ref={galleryInputRef}
          id={inputId}
          type="file"
          accept={ALL_ACCEPT}
          disabled={disabled || isUploading}
          onChange={handleInputChange}
          className="sr-only"
        />

        {allowCamera ? (
          <input
            ref={cameraInputRef}
            id={cameraInputId}
            type="file"
            accept={IMAGE_ACCEPT}
            capture={cameraFacing}
            disabled={disabled || isUploading}
            onChange={handleInputChange}
            className="sr-only"
          />
        ) : null}

        <div className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--gms-bg-surface)] text-[var(--gms-brand-primary)] shadow-xs">
          <NavIcon name="upload" className="h-5 w-5" />
        </div>

        <p className="mt-3 text-sm font-medium text-[var(--gms-text-primary)]">
          {en.ui.fileUpload.dropzoneTitle}
        </p>
        <p className="mt-1 text-xs text-[var(--gms-text-secondary)]">{hint}</p>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            disabled={disabled || isUploading}
            onClick={() => galleryInputRef.current?.click()}
            className="inline-flex min-h-[40px] items-center justify-center rounded-xl border border-[var(--gms-border-strong)] bg-[var(--gms-bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--gms-text-primary)] transition hover:bg-[var(--gms-bg-surface-hover)] focus-visible:outline-2 focus-visible:outline-[var(--gms-brand-primary)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {en.ui.fileUpload.chooseFile}
          </button>

          {allowCamera ? (
            <button
              type="button"
              disabled={disabled || isUploading}
              onClick={() => cameraInputRef.current?.click()}
              className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-[var(--gms-border-strong)] bg-[var(--gms-bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--gms-text-primary)] transition hover:bg-[var(--gms-bg-surface-hover)] focus-visible:outline-2 focus-visible:outline-[var(--gms-brand-primary)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <CameraIcon className="h-4 w-4 text-[var(--gms-brand-primary)]" />
              <span>{en.ui.fileUpload.takePhoto}</span>
            </button>
          ) : null}
        </div>
      </div>

      {selectedFile ? (
        <div className="flex flex-col gap-3 rounded-xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            {previewUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={previewUrl}
                alt={en.ui.fileUpload.previewAlt}
                className="h-14 w-14 shrink-0 rounded-lg border border-[var(--gms-border)] object-cover"
              />
            ) : (
              <div className="inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-[var(--gms-border)] bg-[var(--gms-bg-surface-muted)] text-[var(--gms-brand-primary)]">
                <FileDocumentIcon className="h-6 w-6" />
              </div>
            )}

            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-[var(--gms-text-primary)]">
                {selectedFile.name}
              </p>
              <p className="text-xs text-[var(--gms-text-secondary)]">
                {formatFileSize(selectedFile.size)}
                {selectedFile.type === "application/pdf"
                  ? ` · ${en.ui.fileUpload.pdfPreviewLabel}`
                  : ""}
              </p>
              {uploadedFile ? (
                <span className="mt-1 inline-flex items-center rounded-full bg-[var(--gms-status-positive-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--gms-status-positive-text)]">
                  {en.ui.fileUpload.uploadedBadge}
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {!autoUpload && !uploadedFile ? (
              <button
                type="button"
                disabled={disabled || isUploading}
                onClick={() => void performUpload(selectedFile)}
                className="inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-[var(--gms-brand-primary)] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[var(--gms-brand-primary-hover)] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isUploading ? (
                  <>
                    <SpinnerIcon className="h-3.5 w-3.5 animate-spin" />
                    <span>{en.ui.fileUpload.uploading}</span>
                  </>
                ) : (
                  <span>{en.ui.fileUpload.uploadButton}</span>
                )}
              </button>
            ) : null}

            <button
              type="button"
              disabled={isUploading}
              onClick={handleClear}
              aria-label={en.ui.common.remove}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--gms-border)] text-[var(--gms-text-secondary)] transition hover:bg-[var(--gms-bg-surface-hover)] hover:text-[var(--gms-text-primary)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <CloseIcon className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : null}

      {errorMessage ? (
        <p
          role="alert"
          className="text-xs font-medium text-[var(--gms-status-danger-text)]"
        >
          {errorMessage}
        </p>
      ) : null}
    </div>
  );
}
