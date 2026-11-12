import type { Appointment } from '@/features/appointments/appointment-model';
import type { MedicalDocument } from '@/features/vault/vault-model';
import type { BringItem, Prep, Question } from '@/features/appointments/prep-model';
import type { Passport, PassportDocument, PassportFields } from '@/features/passport/passport-model';
import type { HealthMeasurement, HealthMetricType } from './health-measurement';

// Core profile/health/chat migrations are applied. M6E Vault/appointment types describe the review-only pending migration.
export type Sex = 'female' | 'male' | 'intersex';
export type BloodType = 'A+' | 'A-' | 'B+' | 'B-' | 'AB+' | 'AB-' | 'O+' | 'O-';

export type ProfileFields = {
  full_name: string | null;
  date_of_birth: string | null;
  sex: Sex | null;
  height_cm: number | null;
  weight_kg: number | null;
  blood_type: BloodType | null;
};

export type Profile = ProfileFields & {
  id: string;
  created_at: string;
  updated_at: string;
};

export type VolunteerCampaign = { id: string; title: string; organisation: string; category: string; emirate: string; venue: string | null; latitude: number | null; longitude: number | null; starts_on: string; ends_on: string; source_url: string; verified_on: string; created_at: string };
export type Database = {
  public: {
    Tables: {
      // Pending migration 20261115000100: read-only, may be missing until applied.
      volunteer_campaigns: {Row:VolunteerCampaign; Insert:never; Update:never; Relationships:[]};
      appointments: {Row:Appointment; Insert:Omit<Appointment,'created_at'|'updated_at'>; Update:Partial<Omit<Appointment,'id'|'user_id'|'created_at'|'updated_at'>>; Relationships:[]};
      medical_documents: {Row:MedicalDocument; Insert:Omit<MedicalDocument,'created_at'|'updated_at'|'upload_status'>; Update:Partial<Pick<MedicalDocument,'title'|'category'|'document_date'>>; Relationships:[]};
      // M7 (pending migration 20261113000100): may be missing on the hosted database until applied.
      appointment_prep: {Row:Prep; Insert:Omit<Prep,'created_at'|'updated_at'|'follow_up_appointment_id'>&{follow_up_appointment_id?:string|null}; Update:Partial<Omit<Prep,'appointment_id'|'user_id'|'created_at'|'updated_at'>>; Relationships:[]};
      appointment_questions: {Row:Question; Insert:Pick<Question,'appointment_id'|'user_id'|'position'|'body'>&{id?:string}; Update:Partial<Pick<Question,'position'|'body'>>; Relationships:[]};
      appointment_bring_items: {Row:BringItem; Insert:Pick<BringItem,'appointment_id'|'user_id'|'position'|'label'|'document_id'>&{id?:string;packed?:boolean}; Update:Partial<Pick<BringItem,'position'|'label'|'packed'>>; Relationships:[]};
      // M7 (pending migration 20261113000200): may be missing on the hosted database until applied.
      health_passports: {Row:Passport; Insert:PassportFields&{user_id:string}; Update:Partial<PassportFields>; Relationships:[]};
      passport_documents: {Row:PassportDocument; Insert:Pick<PassportDocument,'user_id'|'document_id'|'supports'>&{id?:string}; Update:never; Relationships:[]};
      // M8 (pending migration 20261114000100). token_hash is never readable through the API.
      passport_shares: {Row:{id:string;user_id:string;sections:string[];expires_at:string;revoked_at:string|null;created_at:string;view_count:number;last_viewed_at:string|null}; Insert:never; Update:{revoked_at?:string}; Relationships:[]};
      ai_messages: {
        Row: { id: string; conversation_id: string; role: 'user' | 'assistant'; content: string; created_at: string };
        Insert: { id?: string; conversation_id: string; role: 'user'; content: string };
        Update: never;
        Relationships: [];
      };
      ai_conversations: {
        Row: { id: string; user_id: string; title: string | null; created_at: string; updated_at: string };
        Insert: { id?: string; user_id: string; title?: string | null };
        Update: { title?: string | null };
        Relationships: [];
      };
      health_measurements: {
        Row: HealthMeasurement;
        Insert: {
          user_id: string; metric_type: HealthMetricType; unit: HealthMeasurement['unit'];
          source: 'manual'; recorded_at: string;
          value: number | null; systolic: number | null; diastolic: number | null;
        };
        Update: {
          value?: number | null; systolic?: number | null; diastolic?: number | null; recorded_at?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: Profile;
        Insert: Partial<ProfileFields> & { id: string; created_at?: string; updated_at?: string };
        Update: Partial<ProfileFields>;
        Relationships: [];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      vault_document_transition:{Args:{document_id:string;action:string};Returns:string};
      vault_cleanup_candidates:{Args:Record<string,never>;Returns:{id:string;object_path:string;upload_status:string}[]};
      vault_status:{Args:Record<string,never>;Returns:string};
      vault_pin:{Args:{action:string;pin?:string;replacement?:string};Returns:string};
      vault_is_unlocked:{Args:Record<string,never>;Returns:boolean};
      create_passport_share:{Args:{p_sections:string[];p_hours:number};Returns:unknown};
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
