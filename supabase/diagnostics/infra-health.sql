-- VendeWeb: diagnostics only, no row contents, no query text, no credentials.
begin read only;
select pg_size_pretty(pg_database_size(current_database())) as database_size,
       stats_reset, xact_commit, xact_rollback, temp_bytes, blks_hit, blks_read
from pg_stat_database where datname=current_database();

select schemaname,
       case when schemaname='public' and left(relname,5)='food_' then 'vendeweb'
            when schemaname='public' then 'legacy_or_shared' else schemaname end as scope,
       count(*) as tables, sum(n_live_tup) as estimated_rows,
       pg_size_pretty(sum(pg_total_relation_size(relid))) as size
from pg_stat_user_tables
group by 1,2 order by sum(pg_total_relation_size(relid)) desc;

select relname,n_live_tup,n_dead_tup,seq_scan,idx_scan,
       pg_size_pretty(pg_total_relation_size(relid)) as size,last_autovacuum,last_autoanalyze
from pg_stat_user_tables where schemaname='public' and left(relname,5)='food_'
order by coalesce(seq_scan,0)+coalesce(idx_scan,0) desc limit 30;

select queryid,calls,round(total_exec_time::numeric,1) total_ms,round(mean_exec_time::numeric,3) mean_ms,
       rows,temp_blks_written
from extensions.pg_stat_statements order by total_exec_time desc limit 25;

select jobid,jobname,schedule,active from cron.job order by jobid;
select jobid,status,count(*) as runs,min(start_time) as first_run,max(start_time) as last_run,
       round(avg(extract(epoch from end_time-start_time))::numeric,3) as mean_seconds
from cron.job_run_details group by jobid,status order by runs desc;

select n.nspname as schema,count(*) filter(where c.relkind='r') as tables,
       count(*) filter(where c.relkind='r' and not c.relrowsecurity) as tables_without_rls
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname in ('public','private','food_business_private','food_modules_private','food_fitness_private')
group by 1;
select version,name from supabase_migrations.schema_migrations order by version desc limit 15;
commit;
