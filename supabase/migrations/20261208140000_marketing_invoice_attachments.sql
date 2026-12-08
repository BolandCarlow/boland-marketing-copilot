insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('marketing-invoice-documents', 'marketing-invoice-documents', false, 4194304,
  array['application/pdf', 'image/png'])
on conflict (id) do update set public = false,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

alter table public.marketing_invoices
  add column if not exists attachment_path text,
  add column if not exists attachment_name text;

alter table public.marketing_invoices
  add constraint marketing_invoice_attachment_valid check (
    (attachment_path is null and attachment_name is null)
    or (
      attachment_path is not null and attachment_name is not null
      and char_length(attachment_name) between 5 and 180
      and attachment_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|png)$'
      and split_part(attachment_path, '/', 2) = id::text
      and lower(right(attachment_name, 4)) = right(attachment_path, 4)
    )
  );

create policy "Staff can upload invoice documents in their own folder"
  on storage.objects for insert to authenticated with check (
    bucket_id = 'marketing-invoice-documents'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}\.(pdf|png)$'
  );

create policy "Staff can read documents attached to invoices they can read"
  on storage.objects for select to authenticated using (
    bucket_id = 'marketing-invoice-documents'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or exists (select 1 from public.marketing_invoices invoice
        where invoice.attachment_path = storage.objects.name)
    )
  );

create policy "Staff can clean up their unattached invoice documents"
  on storage.objects for delete to authenticated using (
    bucket_id = 'marketing-invoice-documents'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and not exists (select 1 from public.marketing_invoices invoice
      where invoice.attachment_path = storage.objects.name)
  );
