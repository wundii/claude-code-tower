//! What the core does for PDFs: their pages for the UI, and the files that lie in them.

use std::fs;
use std::path::{Path, PathBuf};

use super::Core;
use crate::file_view;
use crate::pdf::{self, Existing, PdfError};

/// Where embedded files and the images of messages lie while the user looks at them, below
/// Tower's own folder.
pub(super) const UNPACKED_FOLDER: &str = "unpacked";

impl Core {
    /// What a PDF holds, as base64. `None` if it is gone, too large or no PDF.
    pub fn pdf_data(&self, path: &Path) -> Option<String> {
        file_view::pdf_data(self.file_system.as_ref(), path)
    }

    /// Unpacks an embedded file for looking at it and says where it lies.
    ///
    /// # Errors
    ///
    /// Fails if the PDF does not hold the file or it cannot be written.
    pub fn unpack_pdf_file(
        &self,
        path: &Path,
        index: u32,
        name: &str,
    ) -> Result<PathBuf, PdfError> {
        let folder = self.data_folder.join(UNPACKED_FOLDER);

        pdf::unpack(
            self.file_system.as_ref(),
            path,
            index as usize,
            name,
            &folder,
        )
        .map(|(_, file)| file)
    }

    /// Opens an embedded file in the program the desktop has for it.
    ///
    /// # Errors
    ///
    /// Fails if the PDF does not hold the file, if it is a program, or if the desktop cannot
    /// open it.
    pub fn open_pdf_file(&self, path: &Path, index: u32, name: &str) -> Result<(), PdfError> {
        let folder = self.data_folder.join(UNPACKED_FOLDER);
        let (about, file) = pdf::unpack(
            self.file_system.as_ref(),
            path,
            index as usize,
            name,
            &folder,
        )?;
        if about.program {
            return Err(PdfError::Program);
        }

        self.links
            .open_with_desktop(&file.to_string_lossy())
            .map_err(|_| PdfError::NotOpened)
    }

    /// Writes an embedded file to where the user wants it.
    ///
    /// # Errors
    ///
    /// Fails if the PDF does not hold the file or it cannot be written.
    pub fn save_pdf_file(
        &self,
        path: &Path,
        index: u32,
        name: &str,
        target: &Path,
    ) -> Result<(), PdfError> {
        pdf::save(
            self.file_system.as_ref(),
            path,
            index as usize,
            name,
            target,
        )
    }

    /// Writes all embedded files into a folder. The answer names those that are there
    /// already, if that was to be asked; then nothing was written.
    ///
    /// # Errors
    ///
    /// Fails if the PDF cannot be read or a file cannot be written.
    pub fn save_pdf_files(
        &self,
        path: &Path,
        folder: &Path,
        existing: Existing,
    ) -> Result<Vec<String>, PdfError> {
        pdf::save_all(self.file_system.as_ref(), path, folder, existing)
    }

    /// Takes away what was unpacked while Tower ran before.
    pub fn clear_unpacked(&self) {
        // Nothing there is the usual case, and what cannot go now goes the next time.
        let _ = fs::remove_dir_all(self.data_folder.join(UNPACKED_FOLDER));
    }
}
