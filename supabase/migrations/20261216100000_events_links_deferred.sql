-- Supprimer une organisation (ou un projet) vide en même temps le projet et
-- les rôles d'un événement : deux ON DELETE SET NULL sur la même ligne. Postgres
-- vérifiait le lien vers le rôle entre les deux mises à null et refusait toute
-- la suppression (« events_role_id_fkey »). Vérifier ces liens à la fin de la
-- transaction règle l'ordre ; la trace reste, sans lien. Test : e2e/deletion.spec.ts.

alter table public.events
  alter constraint events_role_id_fkey deferrable initially deferred,
  alter constraint events_project_id_fkey deferrable initially deferred,
  alter constraint events_org_id_fkey deferrable initially deferred;
