-- ΑΝΑΙΡΕΣΗ της 20261230000000_legal_acceptances. ΠΡΟΣΟΧΗ: σβήνει ΟΛΕΣ τις αποδοχές όρων, δηλαδή την απόδειξη ποιος δέχτηκε τι και πότε.
-- Πάρε πρώτα αντίγραφο του πίνακα. Ξανατρέξιμο. Στο τέλος πρέπει να δεις «LEGAL ACCEPTANCES REMOVED».
begin;
drop table if exists public.legal_acceptances;
commit;
select 'LEGAL ACCEPTANCES REMOVED' as result;
