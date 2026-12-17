alter table public.stock_list_insights
  drop constraint if exists stock_list_insights_cards_check,
  add constraint stock_list_insights_cards_check
    check (jsonb_typeof(cards) = 'array' and jsonb_array_length(cards) <= 10);
