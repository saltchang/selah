-- Editors upload MusicXML, as text and compressed, and MIDI beside PDF.
ALTER TABLE score_file DROP CONSTRAINT score_file_format_check;
ALTER TABLE score_file ADD CONSTRAINT score_file_format_check CHECK (format IN ('pdf', 'musicxml', 'mxl', 'midi'));
