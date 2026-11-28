// Configuração do site — troque os dois valores abaixo pelos do SEU projeto Supabase.
// Onde encontrar: Supabase → seu projeto → botão "Connect" (ou Project Settings → API Keys).
// A chave aqui é a PÚBLICA ("publishable" ou "anon"). Ela pode ficar à mostra:
// quem protege os dados são as regras do banco (supabase.sql).
// NUNCA coloque aqui a chave "secret" ou "service_role".
window.MAPA_CONFIG = {
  supabaseUrl: 'https://fzuqgsssgsvrsmdeurmc.supabase.co',  // ex.: https://abcdefgh.supabase.co
  supabaseKey: 'sb_publishable_8A7aTCSUULPL3-KUxQo-uA_0zThn99r',  // ex.: sb_publishable_... ou eyJhbGciOi...
  googleBooksKey: ''   // opcional: chave do Google Livros, se a busca de capas no Google falhar com frequência
};
