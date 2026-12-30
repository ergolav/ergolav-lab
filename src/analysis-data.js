// Τα κείμενα των αναλύσεων (~1 MB) χωριστά από το ξεκίνημα της εφαρμογής: κατεβαίνουν λίγο μετά το άνοιγμα, ή νωρίτερα αν τα ζητήσει μια οθόνη.
// Ως τότε τα δύο είναι null· όποιος τα χρειάζεται περιμένει πρώτα το loadAnalysisData().
export let CASE_DATA = null, ANALYSES = null;
let loading = null;
export const analysisReady = () => !!CASE_DATA;
export function loadAnalysisData(){
  const v = new URL(import.meta.url).search;      // ίδια έκδοση με την εφαρμογή (?v του Pages)
  return loading ??= Promise.all([import('./cases-data.js' + v), import('./analyses-data.js' + v)])
    .then(([c, a]) => { ANALYSES = a.ANALYSES; CASE_DATA = c.CASE_DATA; }, e => { loading = null; throw e; });      // χωρίς σήμα: ξαναδοκιμάζει την επόμενη φορά
}
