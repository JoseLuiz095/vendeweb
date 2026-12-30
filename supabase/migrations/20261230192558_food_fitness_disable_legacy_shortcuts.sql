revoke execute on function public.food_fitness_public_quick_sheet_v1(uuid, text),
  public.food_fitness_claim_preassignment_v1(uuid, text),
  public.food_fitness_quick_assign_workout_v1(uuid, uuid, uuid, text, text, text, jsonb)
  from public, anon, authenticated;
