-- Re-read the restored dashboard configuration; no role override or grant change.
notify pgrst, 'reload config';
notify pgrst, 'reload schema';
