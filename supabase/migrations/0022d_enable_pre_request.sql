grant execute on function private.check_request() to service_role;
grant execute on function private.client_key() to service_role;
alter role authenticator set pgrst.db_pre_request = 'private.check_request';
notify pgrst, 'reload config';
