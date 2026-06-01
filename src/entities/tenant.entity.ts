import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('tenants')
export class Tenant {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 255 })
  name!: string;

  @Column({ name: 'api_key_hash', type: 'char', length: 64 })
  apiKeyHash!: string;

  @Column({ type: 'jsonb', default: {} })
  config!: {
    theme?: {
      primaryColor?: string;
      fontFamily?: string;
      logoUrl?: string;
      widgetPosition?: 'bottom-right' | 'bottom-left';
    };
    welcomeMessage?: string;
    features?: {
      fileAttachments?: boolean;
      csatEnabled?: boolean;
      escalationEnabled?: boolean;
    };
    allowedOrigins?: string[];
  };

  @Column({ name: 'faq_threshold', type: 'float', default: 0.65 })
  faqThreshold!: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
