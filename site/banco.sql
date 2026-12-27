-- A tabela dos números do site (api/visita.js). Rode uma vez no banco.
-- quem: um código que muda todo dia. O IP não é guardado, e o que a pessoa fala, escreve ou envia nem chega aqui.
create table if not exists eventos (
  id bigint generated always as identity primary key,
  quando timestamptz not null default now(),
  quem text not null,
  o_que text not null,
  detalhe text,
  origem text,
  lugar text,
  aparelho text,
  navegador text
);
create index if not exists eventos_quando on eventos (quando);
create index if not exists eventos_quem on eventos (quem, quando);
