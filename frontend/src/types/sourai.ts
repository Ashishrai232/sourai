export type SectionId =
  | "today"
  | "habits"
  | "goals"
  | "bookshelf"
  | "wants"
  | "progress"
  | "settings";

export type ThemeMode = "dark" | "light";

export interface HealthStatus {
  status: string;
  app: string;
  db_path: string;
  schema_version: number;
  tables: string[];
  timestamp: string;
}

export interface Settings {
  id: number;
  app_name: string;
  theme: ThemeMode;
  accent_color: string;
  sidebar_collapsed: boolean;
  office_target_hours: number;
  office_work_minutes: number;
  office_break_minutes: number;
  created_at: string;
  updated_at: string;
}

export interface SettingsUpdate {
  theme?: ThemeMode;
  accent_color?: string;
  sidebar_collapsed?: boolean;
  office_target_hours?: number;
  office_work_minutes?: number;
  office_break_minutes?: number;
}

export interface Pillar {
  id: number;
  name: string;
  slug: string;
  color: string;
  icon: string;
  sort_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface PillarCreate {
  name: string;
  color: string;
  icon?: string;
  sort_order?: number;
}

export interface PillarUpdate {
  name?: string;
  color?: string;
  icon?: string;
  sort_order?: number;
  is_active?: boolean;
}

export interface SuggestionItem {
  id: string;
  section: SectionId;
  title: string;
  description: string;
  badge: string;
  priority: "low" | "medium" | "high";
  action_label: string;
  action_section: SectionId;
}

export interface NavSectionMeta {
  id: SectionId;
  label: string;
  shortLabel: string;
  subtitle: string;
}
