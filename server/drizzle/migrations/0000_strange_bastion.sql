CREATE TABLE `comparison_results` (
	`id` text PRIMARY KEY NOT NULL,
	`task_id` text NOT NULL,
	`result_json` text NOT NULL,
	`result_blob_id` text,
	`final_json` text,
	`final_blob_id` text,
	`records_count` integer,
	`token_usage` integer,
	`created_at` text NOT NULL,
	FOREIGN KEY (`task_id`) REFERENCES `extraction_tasks`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `dataset_records` (
	`id` text PRIMARY KEY NOT NULL,
	`dataset_id` text NOT NULL,
	`record_id` text NOT NULL,
	`source` text DEFAULT 'manual',
	`added_by` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`dataset_id`) REFERENCES `datasets`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`record_id`) REFERENCES `material_records`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `dataset_tags` (
	`id` text PRIMARY KEY NOT NULL,
	`dataset_id` text NOT NULL,
	`tag_id` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`dataset_id`) REFERENCES `datasets`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`tag_id`) REFERENCES `tags`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `dataset_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`dataset_id` text NOT NULL,
	`version` integer NOT NULL,
	`snapshot_json` text NOT NULL,
	`record_count` integer DEFAULT 0,
	`changelog` text,
	`created_by` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`dataset_id`) REFERENCES `datasets`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `datasets` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`version` integer DEFAULT 1 NOT NULL,
	`status` integer DEFAULT 1 NOT NULL,
	`records_count` integer DEFAULT 0,
	`created_by` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `extraction_blobs` (
	`id` text PRIMARY KEY NOT NULL,
	`record_id` text NOT NULL,
	`blob_type` text NOT NULL,
	`content` text NOT NULL,
	`content_hash` text NOT NULL,
	`size_bytes` integer NOT NULL,
	`compression` text DEFAULT 'none',
	`created_at` text NOT NULL,
	FOREIGN KEY (`record_id`) REFERENCES `material_records`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `extraction_results` (
	`id` text PRIMARY KEY NOT NULL,
	`task_id` text NOT NULL,
	`source_model` text NOT NULL,
	`batch_index` integer DEFAULT 0 NOT NULL,
	`result_json` text NOT NULL,
	`result_blob_id` text,
	`records_count` integer,
	`token_usage` integer,
	`created_at` text NOT NULL,
	FOREIGN KEY (`task_id`) REFERENCES `extraction_tasks`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `extraction_tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`input_text` text NOT NULL,
	`project_id` text,
	`status` text DEFAULT 'pending' NOT NULL,
	`model_a_config_id` text,
	`model_b_config_id` text,
	`model_c_config_id` text,
	`prompt_template_id` text,
	`field_config_id` text,
	`source_type` text DEFAULT 'text' NOT NULL,
	`file_id` text,
	`ocr_status` text DEFAULT 'pending' NOT NULL,
	`ocr_text` text,
	`ocr_text_blob_id` text,
	`ocr_provider` text,
	`original_file_name` text,
	`error_message` text,
	`progress_stage` text,
	`progress_current` integer DEFAULT 0 NOT NULL,
	`progress_total` integer DEFAULT 0 NOT NULL,
	`results_count` integer DEFAULT 0,
	`records_count` integer DEFAULT 0,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`prompt_template_id`) REFERENCES `prompt_templates`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`field_config_id`) REFERENCES `field_configs`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`file_id`) REFERENCES `uploaded_files`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `field_config_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`config_id` text NOT NULL,
	`version` text NOT NULL,
	`fields_json` text NOT NULL,
	`categories_json` text,
	`changelog` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`config_id`) REFERENCES `field_configs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `field_configs` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`fields_json` text NOT NULL,
	`categories_json` text,
	`is_default` integer DEFAULT 0 NOT NULL,
	`current_version` text DEFAULT '1.0.0',
	`usage_count` integer DEFAULT 0,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `knowledge_entries` (
	`id` text PRIMARY KEY NOT NULL,
	`entry_type` text NOT NULL,
	`title` text NOT NULL,
	`content` text NOT NULL,
	`content_blob_id` text,
	`source_record_id` text,
	`source_file_id` text,
	`metadata_json` text,
	`embedding_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`source_record_id`) REFERENCES `material_records`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`source_file_id`) REFERENCES `uploaded_files`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `knowledge_graph_edges` (
	`id` text PRIMARY KEY NOT NULL,
	`knowledge_entry_id` text,
	`source_node_id` text NOT NULL,
	`target_node_id` text NOT NULL,
	`relation_type` text NOT NULL,
	`properties_json` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`knowledge_entry_id`) REFERENCES `knowledge_entries`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`source_node_id`) REFERENCES `knowledge_graph_nodes`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`target_node_id`) REFERENCES `knowledge_graph_nodes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `knowledge_graph_nodes` (
	`id` text PRIMARY KEY NOT NULL,
	`knowledge_entry_id` text,
	`entity_type` text NOT NULL,
	`entity_name` text NOT NULL,
	`entity_value` text,
	`properties_json` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`knowledge_entry_id`) REFERENCES `knowledge_entries`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `knowledge_tags` (
	`id` text PRIMARY KEY NOT NULL,
	`knowledge_entry_id` text NOT NULL,
	`tag_id` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`knowledge_entry_id`) REFERENCES `knowledge_entries`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`tag_id`) REFERENCES `tags`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `material_records` (
	`id` text PRIMARY KEY NOT NULL,
	`task_id` text NOT NULL,
	`source_file_id` text,
	`source_model` text,
	`batch_index` integer DEFAULT 0,
	`record_index` integer DEFAULT 0,
	`serial_no` text,
	`system_code` text,
	`system_name` text,
	`system_country` text,
	`std_no` text,
	`std_name` text,
	`std_remark` text,
	`publish_date` text,
	`grade_name` text,
	`mat_no_type` text,
	`mat_no` text,
	`base_element` text,
	`grade_desc` text,
	`mat_category_tech` text,
	`mat_category_industry` text,
	`product_category` text,
	`shape` text,
	`usage` text,
	`delivery_condition` text,
	`Fe` text,
	`C` text,
	`Mn` text,
	`Si` text,
	`S` text,
	`P` text,
	`Cr` text,
	`Ni` text,
	`Mo` text,
	`W` text,
	`V` text,
	`Ti` text,
	`B` text,
	`Cu` text,
	`Nb` text,
	`Ca` text,
	`Pb` text,
	`Al` text,
	`Co` text,
	`Re` text,
	`N` text,
	`Als` text,
	`Alr` text,
	`Zn` text,
	`Zr` text,
	`ceq_formula` text,
	`ceq_value` text,
	`pcm_formula` text,
	`pcm_value` text,
	`smelting_process` text,
	`casting_process` text,
	`forming_process` text,
	`heat_treatment` text,
	`surface_treatment` text,
	`tensile_strength` text,
	`yield_strength` text,
	`elongation` text,
	`reduction_area` text,
	`impact_energy` text,
	`hardness_hb` text,
	`hardness_hrc` text,
	`bend_diameter` text,
	`bend_angle` text,
	`impact_temp` text,
	`chem_remark` text,
	`mech_remark` text,
	`other_remark` text,
	`extra_data` text,
	`extra_data_blob_id` text,
	`validation_status` text DEFAULT 'pending',
	`confidence_score` real,
	`validated_at` text,
	`validated_by` text,
	`validations_count` integer DEFAULT 0,
	`failed_validations_count` integer DEFAULT 0,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`task_id`) REFERENCES `extraction_tasks`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`source_file_id`) REFERENCES `uploaded_files`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `model_config_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`config_id` text NOT NULL,
	`version` text NOT NULL,
	`api_key` text,
	`base_url` text,
	`model_id` text,
	`max_tokens` integer,
	`temperature` real,
	`changelog` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`config_id`) REFERENCES `model_configs`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `model_configs` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`provider` text NOT NULL,
	`api_key` text NOT NULL,
	`secret_key` text,
	`base_url` text,
	`model_id` text NOT NULL,
	`max_tokens` integer DEFAULT 4096 NOT NULL,
	`temperature` real DEFAULT 0.1 NOT NULL,
	`is_enabled` integer DEFAULT 1 NOT NULL,
	`current_version` text DEFAULT '1.0.0',
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `ocr_configs` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`provider` text NOT NULL,
	`api_key` text,
	`base_url` text,
	`model_id` text,
	`is_primary` integer DEFAULT 1 NOT NULL,
	`enabled` integer DEFAULT 1 NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `project_members` (
	`id` text PRIMARY KEY NOT NULL,
	`project_id` text NOT NULL,
	`user_id` text,
	`role` text DEFAULT 'viewer' NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`project_id`) REFERENCES `projects`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `projects` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`owner_id` text,
	`status` integer DEFAULT 1 NOT NULL,
	`tasks_count` integer DEFAULT 0,
	`records_count` integer DEFAULT 0,
	`datasets_count` integer DEFAULT 0,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `prompt_template_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`template_id` text NOT NULL,
	`version` text NOT NULL,
	`system_prompt` text NOT NULL,
	`user_prompt_template` text NOT NULL,
	`changelog` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`template_id`) REFERENCES `prompt_templates`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `prompt_templates` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`system_prompt` text NOT NULL,
	`user_prompt_template` text NOT NULL,
	`is_default` integer DEFAULT 0 NOT NULL,
	`current_version` text DEFAULT '1.0.0',
	`usage_count` integer DEFAULT 0,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `record_reviews` (
	`id` text PRIMARY KEY NOT NULL,
	`record_id` text NOT NULL,
	`action` text NOT NULL,
	`comment` text,
	`changes_json` text,
	`reviewed_by` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`record_id`) REFERENCES `material_records`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `record_tags` (
	`id` text PRIMARY KEY NOT NULL,
	`record_id` text NOT NULL,
	`tag_id` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`record_id`) REFERENCES `material_records`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`tag_id`) REFERENCES `tags`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `record_validations` (
	`id` text PRIMARY KEY NOT NULL,
	`record_id` text NOT NULL,
	`validation_type` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`issues_json` text,
	`validated_by` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`record_id`) REFERENCES `material_records`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `tags` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`color` text DEFAULT '#1890ff',
	`category` text,
	`usage_count` integer DEFAULT 0,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `uploaded_files` (
	`id` text PRIMARY KEY NOT NULL,
	`file_name` text NOT NULL,
	`file_path` text NOT NULL,
	`file_size` integer NOT NULL,
	`mime_type` text,
	`file_hash` text,
	`parsed_records_count` integer DEFAULT 0,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text,
	`email` text,
	`password_hash` text,
	`status` integer DEFAULT 1,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
