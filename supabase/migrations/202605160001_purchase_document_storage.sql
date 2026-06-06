insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'purchase-documents',
  'purchase-documents',
  true,
  20971520,
  array[
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/heic',
    'image/heif',
    'application/pdf'
  ]
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'dev authenticated read purchase_documents'
  ) then
    create policy "dev authenticated read purchase_documents"
      on storage.objects
      for select
      to authenticated
      using (bucket_id = 'purchase-documents');
  end if;

  if not exists (
    select 1
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'dev authenticated insert purchase_documents'
  ) then
    create policy "dev authenticated insert purchase_documents"
      on storage.objects
      for insert
      to authenticated
      with check (bucket_id = 'purchase-documents');
  end if;

  if not exists (
    select 1
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'dev authenticated update purchase_documents'
  ) then
    create policy "dev authenticated update purchase_documents"
      on storage.objects
      for update
      to authenticated
      using (bucket_id = 'purchase-documents')
      with check (bucket_id = 'purchase-documents');
  end if;

  if not exists (
    select 1
    from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'dev authenticated delete purchase_documents'
  ) then
    create policy "dev authenticated delete purchase_documents"
      on storage.objects
      for delete
      to authenticated
      using (bucket_id = 'purchase-documents');
  end if;
end
$$;
