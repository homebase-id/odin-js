import { Label, t } from '@homebase-id/common-app';
import { PasswordInput } from '../../components/Password/PasswordInput';

/**
 * The owner's password, asked for when an app wants drives created zero knowledge and this session holds no zero-knowledge
 * master key to make their keys with (ZkPasswordNeededError). `text` says what else the password is for: giving the
 * app the permission to sign documents.
 */
export const ZkPasswordField = ({
  onChange,
  text,
  required = true,
}: {
  onChange: (password: string) => void;
  text?: string;
  required?: boolean;
}) => (
  <div className="my-6">
    <p className="mb-2 text-muted-foreground">
      {text ??
        t(
          'This app asked for private drives. Enter your password to create them: only your own devices will hold their keys, not the server.'
        )}
    </p>
    <Label htmlFor="zk-password" className="text-sm leading-7">
      {t('Password')}
    </Label>
    <PasswordInput
      name="zk-password"
      id="zk-password"
      autoFocus
      required={required}
      onChange={(e) => onChange(e.target.value)}
      autoComplete="current-password"
    />
  </div>
);
