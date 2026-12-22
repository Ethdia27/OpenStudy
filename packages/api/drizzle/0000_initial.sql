CREATE TYPE "public"."assessment_type" AS ENUM('exam', 'mock', 'past_paper', 'test', 'quiz', 'homework', 'coursework', 'practical', 'other');--> statement-breakpoint
CREATE TYPE "public"."key_scope" AS ENUM('read', 'write');--> statement-breakpoint
CREATE TYPE "public"."revision_activity" AS ENUM('diagnose', 'relearn', 'practise', 'maintain');--> statement-breakpoint
CREATE TYPE "public"."task_status" AS ENUM('pending', 'completed', 'skipped', 'missed');--> statement-breakpoint
CREATE TYPE "public"."user_priority" AS ENUM('low', 'normal', 'high');--> statement-breakpoint
CREATE TABLE "api_keys" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"label" text,
	"hash" text NOT NULL,
	"hint" text NOT NULL,
	"scope" "key_scope" NOT NULL,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "api_keys_hash_unique" UNIQUE("hash")
);
--> statement-breakpoint
CREATE TABLE "assessment_results" (
	"assessment_id" uuid NOT NULL,
	"topic_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"score" double precision,
	"maximum_score" double precision,
	"difficulty" double precision,
	CONSTRAINT "assessment_results_assessment_id_topic_id_pk" PRIMARY KEY("assessment_id","topic_id"),
	CONSTRAINT "assessment_results_score_range" CHECK ("assessment_results"."score" between 0 and "assessment_results"."maximum_score")
);
--> statement-breakpoint
CREATE TABLE "assessments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"student_id" uuid NOT NULL,
	"subject_id" uuid NOT NULL,
	"qualification_id" uuid,
	"title" text,
	"score" double precision,
	"maximum_score" double precision NOT NULL,
	"assessed_on" date NOT NULL,
	"assessed_at" text NOT NULL,
	"assessment_type" "assessment_type" NOT NULL,
	"exam_board" text,
	"difficulty" double precision,
	"weight" double precision NOT NULL,
	"metadata" jsonb NOT NULL,
	"fingerprint" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assessments_score_range" CHECK ("assessments"."score" between 0 and "assessments"."maximum_score"),
	CONSTRAINT "assessments_maximum_score_positive" CHECK ("assessments"."maximum_score" > 0)
);
--> statement-breakpoint
CREATE TABLE "qualifications" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid,
	"code" text,
	"name" text NOT NULL,
	"system" text,
	CONSTRAINT "qualifications_user_id_name" UNIQUE NULLS NOT DISTINCT("user_id","name")
);
--> statement-breakpoint
CREATE TABLE "revision_plans" (
	"id" uuid PRIMARY KEY NOT NULL,
	"student_id" uuid NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"availability" jsonb NOT NULL,
	"unused_minutes" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "revision_tasks" (
	"id" uuid PRIMARY KEY NOT NULL,
	"plan_id" uuid NOT NULL,
	"topic_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"date" date NOT NULL,
	"minutes" integer NOT NULL,
	"activity" "revision_activity" NOT NULL,
	"status" "task_status" NOT NULL,
	"priority_score" double precision NOT NULL,
	"reason" text NOT NULL,
	"original_date" date,
	"completed_on" date,
	"actual_minutes" integer
);
--> statement-breakpoint
CREATE TABLE "students" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"label" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "subjects" (
	"id" uuid PRIMARY KEY NOT NULL,
	"student_id" uuid NOT NULL,
	"name" text NOT NULL,
	"key" text NOT NULL,
	CONSTRAINT "subjects_student_id_key" UNIQUE("student_id","key")
);
--> statement-breakpoint
CREATE TABLE "topics" (
	"id" uuid PRIMARY KEY NOT NULL,
	"subject_id" uuid NOT NULL,
	"name" text NOT NULL,
	"key" text NOT NULL,
	"declared" boolean DEFAULT false NOT NULL,
	"priority" "user_priority" DEFAULT 'normal' NOT NULL,
	CONSTRAINT "topics_subject_id_key" UNIQUE("subject_id","key")
);
--> statement-breakpoint
CREATE TABLE "upcoming_assessment_topics" (
	"upcoming_assessment_id" uuid NOT NULL,
	"topic_id" uuid NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "upcoming_assessment_topics_upcoming_assessment_id_topic_id_pk" PRIMARY KEY("upcoming_assessment_id","topic_id")
);
--> statement-breakpoint
CREATE TABLE "upcoming_assessments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"student_id" uuid NOT NULL,
	"subject_id" uuid NOT NULL,
	"title" text,
	"date" date NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_settings" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"analytics" jsonb NOT NULL,
	"revision" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY NOT NULL,
	"label" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_results" ADD CONSTRAINT "assessment_results_assessment_id_assessments_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."assessments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_results" ADD CONSTRAINT "assessment_results_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_qualification_id_qualifications_id_fk" FOREIGN KEY ("qualification_id") REFERENCES "public"."qualifications"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qualifications" ADD CONSTRAINT "qualifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "revision_plans" ADD CONSTRAINT "revision_plans_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "revision_tasks" ADD CONSTRAINT "revision_tasks_plan_id_revision_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."revision_plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "revision_tasks" ADD CONSTRAINT "revision_tasks_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "students" ADD CONSTRAINT "students_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subjects" ADD CONSTRAINT "subjects_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "topics" ADD CONSTRAINT "topics_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "upcoming_assessment_topics" ADD CONSTRAINT "upcoming_assessment_topics_upcoming_assessment_id_upcoming_assessments_id_fk" FOREIGN KEY ("upcoming_assessment_id") REFERENCES "public"."upcoming_assessments"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "upcoming_assessment_topics" ADD CONSTRAINT "upcoming_assessment_topics_topic_id_topics_id_fk" FOREIGN KEY ("topic_id") REFERENCES "public"."topics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "upcoming_assessments" ADD CONSTRAINT "upcoming_assessments_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "upcoming_assessments" ADD CONSTRAINT "upcoming_assessments_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_settings" ADD CONSTRAINT "user_settings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "api_keys_user_id" ON "api_keys" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "assessment_results_topic_id" ON "assessment_results" USING btree ("topic_id");--> statement-breakpoint
CREATE INDEX "assessments_student_id_assessed_on" ON "assessments" USING btree ("student_id","assessed_on");--> statement-breakpoint
CREATE INDEX "assessments_subject_id" ON "assessments" USING btree ("subject_id");--> statement-breakpoint
CREATE INDEX "assessments_student_id_fingerprint" ON "assessments" USING btree ("student_id","fingerprint");--> statement-breakpoint
CREATE INDEX "revision_plans_student_id" ON "revision_plans" USING btree ("student_id","created_at");--> statement-breakpoint
CREATE INDEX "revision_tasks_plan_id" ON "revision_tasks" USING btree ("plan_id","position");--> statement-breakpoint
CREATE INDEX "revision_tasks_topic_id" ON "revision_tasks" USING btree ("topic_id");--> statement-breakpoint
CREATE INDEX "students_user_id" ON "students" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "upcoming_assessment_topics_topic_id" ON "upcoming_assessment_topics" USING btree ("topic_id");--> statement-breakpoint
CREATE INDEX "upcoming_assessments_student_id_date" ON "upcoming_assessments" USING btree ("student_id","date");--> statement-breakpoint
CREATE INDEX "upcoming_assessments_subject_id" ON "upcoming_assessments" USING btree ("subject_id");