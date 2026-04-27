-- FOLKLORE.AI Supabase Database Schema
-- Run this exactly as written in your Supabase SQL Editor.

-- 1. Create the `profiles` table to track tokens
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID REFERENCES auth.users(id) ON DELETE CASCADE PRIMARY KEY,
  tokens INTEGER NOT NULL DEFAULT 50
);

-- Enable RLS for profiles
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- Allow users to read their own profile
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
CREATE POLICY "Users can view own profile" 
  ON public.profiles FOR SELECT 
  USING (auth.uid() = id);

-- Allow users to update their own profile (optional, or restrict to service role)
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile" 
  ON public.profiles FOR UPDATE 
  USING (auth.uid() = id);


-- 2. Create the trigger to auto-create a profile when someone signs up
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger AS $$
BEGIN
  INSERT INTO public.profiles (id, tokens)
  VALUES (new.id, 50);
  RETURN new;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE PROCEDURE public.handle_new_user();


-- 3. Create the `panels` table for storing generated storyboards
CREATE TABLE IF NOT EXISTS public.panels (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  title TEXT NOT NULL,
  genre TEXT NOT NULL,
  image_url TEXT NOT NULL,
  favorite BOOLEAN DEFAULT false,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
);

-- Enable RLS for panels
ALTER TABLE public.panels ENABLE ROW LEVEL SECURITY;

-- Allow users to interact entirely with their own panels
DROP POLICY IF EXISTS "Users can view own panels" ON public.panels;
CREATE POLICY "Users can view own panels" 
  ON public.panels FOR SELECT 
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own panels" ON public.panels;
CREATE POLICY "Users can insert own panels" 
  ON public.panels FOR INSERT 
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own panels" ON public.panels;
CREATE POLICY "Users can update own panels" 
  ON public.panels FOR UPDATE 
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own panels" ON public.panels;
CREATE POLICY "Users can delete own panels" 
  ON public.panels FOR DELETE 
  USING (auth.uid() = user_id);


-- 4. Enable real-time updates for profiles so tokens update instantly on the frontend
BEGIN;
  DROP PUBLICATION IF EXISTS supabase_realtime;
  CREATE PUBLICATION supabase_realtime;
COMMIT;
ALTER PUBLICATION supabase_realtime ADD TABLE public.profiles;
