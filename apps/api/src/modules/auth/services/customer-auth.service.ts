import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import {
  AuditActorType,
  CustomerAuthRules,
  CustomerStatus,
  ErrorCode,
  type Locale,
  maskEmail,
  maskPhone,
  MessageChannel,
  MessageEvent,
} from '@storeapp/shared';
import { toPkMobile } from '@storeapp/shared/phone';
import { ClsService } from 'nestjs-cls';
import { AuditService } from '../../../core/audit/audit.service';
import { AccessTokenService } from '../../../core/auth/access-token.service';
import { Audience } from '../../../core/auth/auth.constants';
import { CustomerAccessService } from '../../../core/auth/customer-access.service';
import {
  hashPassword,
  needsRehash,
  simulatePasswordCheck,
  verifyPassword,
} from '../../../core/auth/password';
import { SessionStore } from '../../../core/auth/session.store';
import { AppConfig } from '../../../core/config/app-config.service';
import { type RequestContextStore } from '../../../core/context/request-context';
import { DomainError } from '../../../core/http/domain-error';
import { customerGreetingName } from '../../../i18n/customer-names';
import { type Customer } from '../../customers/entities/customer.entity';
import { CustomerCredentialsService } from '../../customers/services/customer-credentials.service';
import { CustomersService, type Identifier } from '../../customers/services/customers.service';
import { MessagingService } from '../../messaging/services/messaging.service';
import { accountLocked, invalidCredentials, linkInvalid, sessionExpired } from '../auth-errors';
import { AuthTokenPurpose, AuthTokenSubject } from '../entities/auth-token.entity';
import { type IssuedSession } from '../issued-session';
import { ContactLimiter } from './contact-limiter.service';
import { LinkTokenService } from './link-token.service';
import { OtpPurpose, OtpService } from './otp.service';

const SESSION_TTL_MS = CustomerAuthRules.SESSION_DAYS * 24 * 3_600_000;
const VERIFY_TTL_MS = CustomerAuthRules.EMAIL_VERIFY_LINK_HOURS * 3_600_000;
const RESET_TTL_MS = CustomerAuthRules.PASSWORD_RESET_LINK_MINUTES * 60_000;

export interface SignedIn {
  session: IssuedSession;
  customer: Customer;
}

type LoginFailure =
  'UNKNOWN_ACCOUNT' | 'LOCKED' | 'BAD_PASSWORD' | 'SUSPENDED' | 'EMAIL_UNVERIFIED';

/**
 * Customer accounts by email and password, by phone code, or both (docs/11-workflows.md
 * §10). Answers never reveal whether an email or phone has an account: registering and
 * resetting always look successful, and the difference is only in the message sent there.
 */
@Injectable()
export class CustomerAuthService {
  private readonly logger = new Logger(CustomerAuthService.name);

  constructor(
    private readonly customers: CustomersService,
    private readonly credentials: CustomerCredentialsService,
    private readonly access: CustomerAccessService,
    private readonly sessions: SessionStore,
    private readonly tokens: AccessTokenService,
    private readonly linkTokens: LinkTokenService,
    private readonly otp: OtpService,
    private readonly limiter: ContactLimiter,
    private readonly messaging: MessagingService,
    private readonly audit: AuditService,
    private readonly config: AppConfig,
    private readonly cls: ClsService<RequestContextStore>,
  ) {}

  // --- email and password ---

  /** Emails a confirmation link, or a note to the owner if the address has an account. */
  async registerByEmail(input: {
    email: string;
    fullName: string;
    password: string;
    locale: Locale;
  }): Promise<void> {
    const { email, fullName, locale } = input;
    await this.limiter.assertMaySend(email, this.ip());
    const customer = await this.customers.registerEmail({
      email,
      fullName,
      passwordHash: await hashPassword(input.password),
      preferredLocale: locale,
    });
    if (customer) return this.sendVerification(customer, email, locale);

    const owner = await this.customers.findByIdentifier({ email });
    if (!owner) return;
    await this.messaging.send({
      event: MessageEvent.ACCOUNT_EXISTS,
      channel: MessageChannel.EMAIL,
      to: email,
      locale,
      values: { name: customerGreetingName(owner, locale), link: this.link(locale, 'login') },
      customerId: owner.id,
    });
  }

  /** Sends the link that proves `email` belongs to the customer. */
  async sendVerification(customer: Customer, email: string, locale: Locale): Promise<void> {
    const token = await this.linkTokens.issue({
      subjectType: AuthTokenSubject.CUSTOMER,
      subjectId: customer.id,
      purpose: AuthTokenPurpose.EMAIL_VERIFY,
      ttlMs: VERIFY_TTL_MS,
      target: email,
    });
    await this.messaging.send({
      event: MessageEvent.EMAIL_VERIFY,
      channel: MessageChannel.EMAIL,
      to: email,
      locale,
      values: {
        name: customerGreetingName(customer, locale),
        link: this.link(locale, 'verify-email', token),
        hours: String(CustomerAuthRules.EMAIL_VERIFY_LINK_HOURS),
      },
      customerId: customer.id,
    });
  }

  /**
   * Confirms an email address. The link proves that its reader owns the address, not that
   * they made the account: that takes the account's session or password. Otherwise somebody
   * could register your address with their password and wait for you to click.
   */
  async verifyEmail(
    token: string,
    proof: { customerId?: string; password?: string },
  ): Promise<{ customer: Customer; session: IssuedSession | null }> {
    const args = [token, AuthTokenSubject.CUSTOMER, AuthTokenPurpose.EMAIL_VERIFY] as const;
    const link = await this.linkTokens.find(...args);
    const customer = link && (await this.customers.findById(link.subjectId));
    if (!link?.target || !customer) throw linkInvalid();

    const signedIn = proof.customerId === customer.id;
    if (!signedIn) {
      if (!customer.passwordHash) {
        throw new DomainError(
          ErrorCode.UNAUTHENTICATED,
          'Sign in, then open the link again',
          HttpStatus.UNAUTHORIZED,
        );
      }
      if (!proof.password) {
        throw new DomainError(
          ErrorCode.PASSWORD_REQUIRED,
          'Enter the password of your account',
          HttpStatus.BAD_REQUEST,
        );
      }
      await this.checkPassword(customer, link.target, proof.password);
      await this.assertNotSuspended(customer, link.target);
    }

    // Used up only now, so a wrong password does not cost the link.
    if (!(await this.linkTokens.consume(...args))) throw linkInvalid();
    this.actAs(customer.id);
    const verified = await this.customers.setVerifiedEmail(customer.id, link.target);
    if (signedIn) return { customer: verified, session: null };
    return { customer: verified, session: await this.signIn(verified, 'email_link') };
  }

  /** `identifier` is an email address or a mobile number, as typed. */
  async login(identifier: string, password: string): Promise<SignedIn> {
    const parsed = parseIdentifier(identifier);
    const customer = parsed && (await this.customers.findByIdentifier(parsed));
    if (!customer) {
      await simulatePasswordCheck(password);
      await this.auditFailure(identifier, null, 'UNKNOWN_ACCOUNT');
      throw invalidCredentials();
    }
    await this.checkPassword(customer, identifier, password);
    await this.assertNotSuspended(customer, identifier);
    if ('email' in parsed && !customer.emailVerifiedAt) {
      await this.auditFailure(identifier, customer.id, 'EMAIL_UNVERIFIED');
      // They may have lost the email. Within the limits, so an earlier link stays good.
      if (!(await this.limiter.take(parsed.email, this.ip()))) {
        await this.sendVerification(customer, parsed.email, customer.preferredLocale);
      }
      throw new DomainError(
        ErrorCode.EMAIL_NOT_VERIFIED,
        'Confirm your email address with the link we sent you',
        HttpStatus.FORBIDDEN,
      );
    }
    const rehashed = needsRehash(customer.passwordHash!) ? await hashPassword(password) : undefined;
    return { customer, session: await this.signIn(customer, 'password', rehashed) };
  }

  // --- phone codes ---

  async requestLoginCode(phoneE164: string, locale: Locale): Promise<void> {
    await this.otp.request({ purpose: OtpPurpose.LOGIN, phoneE164 }, { ip: this.ip(), locale });
  }

  /** Signs in with a code; a number we don't know gets an account. */
  async loginWithCode(
    phoneE164: string,
    code: string,
    locale: Locale,
  ): Promise<SignedIn & { isNew: boolean }> {
    await this.otp.verify({ purpose: OtpPurpose.LOGIN, phoneE164 }, code);
    const { customer, isNew } = await this.customers.findOrCreateByPhone(phoneE164, locale);
    await this.assertNotSuspended(customer, phoneE164);
    return { customer, isNew, session: await this.signIn(customer, 'phone_code') };
  }

  // --- sessions ---

  /** Rotates the refresh token. A replayed (stolen) token ends the whole session. */
  async refresh(refreshToken: string | undefined): Promise<IssuedSession> {
    if (!refreshToken) throw sessionExpired();
    const result = await this.sessions.rotate(Audience.CUSTOMER, refreshToken);
    if (result.status === 'reuse') {
      this.logger.warn({ customerId: result.userId }, 'Refresh token reuse: session revoked');
      await this.record('auth.refresh_reuse', result.userId, { sessionId: result.sessionId });
    }
    if (result.status !== 'ok') throw sessionExpired();
    if (!(await this.access.isActive(result.userId))) {
      await this.sessions.revoke(Audience.CUSTOMER, result.userId, result.sessionId);
      throw sessionExpired();
    }
    return this.issued(result.userId, result);
  }

  /** Ends the session of the refresh token (or, failing that, of the access token). */
  async logout(refreshToken: string | undefined, accessToken: string | undefined): Promise<void> {
    let found = refreshToken ? await this.sessions.find(Audience.CUSTOMER, refreshToken) : null;
    if (!found && accessToken) {
      const claims = this.tokens.verify(accessToken, Audience.CUSTOMER);
      if (claims) found = { sessionId: claims.sid, userId: claims.sub };
    }
    if (!found) return;
    await this.sessions.revoke(Audience.CUSTOMER, found.userId, found.sessionId);
    await this.record('auth.logout', found.userId);
  }

  // --- passwords ---

  /** Always succeeds; only an active account gets the link or code. */
  async requestPasswordReset(identifier: Identifier, locale: Locale): Promise<void> {
    const customer = await this.customers.findByIdentifier(identifier);
    const active = customer?.status === CustomerStatus.ACTIVE;

    if ('phoneE164' in identifier) {
      const { phoneE164 } = identifier;
      await this.otp.request(
        { purpose: OtpPurpose.PASSWORD_RESET, phoneE164 },
        { ip: this.ip(), locale, send: active },
      );
    } else {
      const { email } = identifier;
      await this.limiter.assertMaySend(email, this.ip());
      if (!active || !customer.emailVerifiedAt) return;
      const token = await this.linkTokens.issue({
        subjectType: AuthTokenSubject.CUSTOMER,
        subjectId: customer.id,
        purpose: AuthTokenPurpose.PASSWORD_RESET,
        ttlMs: RESET_TTL_MS,
      });
      await this.messaging.send({
        event: MessageEvent.PASSWORD_RESET,
        channel: MessageChannel.EMAIL,
        to: email,
        locale,
        values: {
          name: customerGreetingName(customer, locale),
          link: this.link(locale, 'reset-password', token),
          minutes: String(CustomerAuthRules.PASSWORD_RESET_LINK_MINUTES),
        },
        customerId: customer.id,
      });
    }
    if (active) {
      await this.audit.record({
        action: 'auth.password_reset_requested',
        entityType: 'customer',
        entityId: customer.id,
      });
    }
  }

  async resetPasswordWithLink(token: string, password: string): Promise<void> {
    // Hash first, so a failure here never burns the single-use link.
    const hash = await hashPassword(password);
    const link = await this.linkTokens.consume(
      token,
      AuthTokenSubject.CUSTOMER,
      AuthTokenPurpose.PASSWORD_RESET,
    );
    if (!link) throw linkInvalid();
    this.actAs(link.subjectId);
    await this.credentials.setPassword(link.subjectId, hash);
  }

  async resetPasswordWithCode(phoneE164: string, code: string, password: string): Promise<void> {
    const hash = await hashPassword(password);
    await this.otp.verify({ purpose: OtpPurpose.PASSWORD_RESET, phoneE164 }, code);
    const customer = await this.customers.findByIdentifier({ phoneE164 });
    if (!customer) throw linkInvalid(); // gone since the code was sent
    this.actAs(customer.id);
    await this.credentials.setPassword(customer.id, hash);
  }

  /**
   * Sets or changes the password, ends every other session and returns a new one for this
   * browser. Customers who only use codes have no current password to give.
   */
  async changePassword(
    customerId: string,
    currentPassword: string | undefined,
    newPassword: string,
  ): Promise<IssuedSession> {
    const customer = await this.customers.get(customerId);
    if (customer.passwordHash) {
      if (!(await verifyPassword(currentPassword ?? '', customer.passwordHash))) {
        throw new DomainError(
          ErrorCode.INVALID_CREDENTIALS,
          'The current password is not correct',
          HttpStatus.BAD_REQUEST,
          [{ field: 'currentPassword', message: 'Not correct' }],
        );
      }
      if (currentPassword === newPassword) {
        throw new DomainError(
          ErrorCode.PASSWORD_REUSED,
          'Choose a password different from the current one',
          HttpStatus.BAD_REQUEST,
          [{ field: 'newPassword', message: 'Same as the current password' }],
        );
      }
    }
    await this.credentials.setPassword(customerId, await hashPassword(newPassword));
    return this.newSession(customerId);
  }

  // --- adding or changing an identifier ---

  /** The address is stored only once its link is opened. */
  async requestEmailChange(customerId: string, email: string, locale: Locale): Promise<void> {
    const customer = await this.customers.get(customerId);
    await this.limiter.assertMaySend(email, this.ip());
    await this.sendVerification(customer, email, locale);
  }

  async requestPhoneChange(customerId: string, phoneE164: string, locale: Locale): Promise<void> {
    await this.otp.request(
      { purpose: OtpPurpose.PHONE_CHANGE, phoneE164, customerId },
      { ip: this.ip(), locale },
    );
  }

  async confirmPhoneChange(customerId: string, phoneE164: string, code: string): Promise<Customer> {
    await this.otp.verify({ purpose: OtpPurpose.PHONE_CHANGE, phoneE164, customerId }, code);
    return this.customers.setVerifiedPhone(customerId, phoneE164);
  }

  // --- helpers ---

  /** Counts wrong passwords towards the lock, which is only revealed to whoever caused it. */
  private async checkPassword(
    customer: Customer,
    identifier: string,
    password: string,
  ): Promise<void> {
    if (customer.lockedUntil && customer.lockedUntil > new Date()) {
      await this.auditFailure(identifier, customer.id, 'LOCKED');
      throw accountLocked(customer.lockedUntil);
    }
    if (await verifyPassword(password, customer.passwordHash)) return;
    const lockedUntil = await this.credentials.recordFailedLogin(customer.id);
    await this.auditFailure(identifier, customer.id, 'BAD_PASSWORD');
    if (!lockedUntil) throw invalidCredentials();
    await this.audit.record({
      action: 'auth.locked',
      entityType: 'customer',
      entityId: customer.id,
      metadata: { lockedUntil, minutes: CustomerAuthRules.LOCKOUT_MINUTES },
    });
    throw accountLocked(lockedUntil);
  }

  /** Call it once they have proved who they are. */
  private async assertNotSuspended(customer: Customer, identifier: string): Promise<void> {
    if (customer.status === CustomerStatus.ACTIVE) return;
    await this.auditFailure(identifier, customer.id, 'SUSPENDED');
    throw new DomainError(
      ErrorCode.ACCOUNT_SUSPENDED,
      'This account is suspended. Contact us for help.',
      HttpStatus.FORBIDDEN,
    );
  }

  private async signIn(
    customer: Customer,
    method: 'password' | 'phone_code' | 'email_link',
    rehashed?: string,
  ): Promise<IssuedSession> {
    await this.credentials.recordSuccessfulLogin(customer.id, rehashed);
    const session = await this.newSession(customer.id);
    await this.record('auth.login', customer.id, { method });
    return session;
  }

  private async newSession(customerId: string): Promise<IssuedSession> {
    return this.issued(
      customerId,
      await this.sessions.create(Audience.CUSTOMER, customerId, SESSION_TTL_MS),
    );
  }

  private issued(
    customerId: string,
    session: { sessionId: string; refreshToken: string; expiresAt: Date },
  ): IssuedSession {
    const access = this.tokens.sign({
      sub: customerId,
      aud: Audience.CUSTOMER,
      sid: session.sessionId,
      pv: 0,
    });
    return {
      accessToken: access.token,
      refreshToken: session.refreshToken,
      accessExpiresAt: access.expiresAt,
      sessionExpiresAt: session.expiresAt,
    };
  }

  /** The token goes in the fragment, which browsers never send to a server or a referrer. */
  private link(locale: Locale, page: string, token?: string): string {
    const url = `${this.config.get('WEB_BASE_URL')}/${locale}/${page}`;
    return token ? `${url}#token=${token}` : url;
  }

  private ip(): string | undefined {
    return this.cls.get('ip');
  }

  /** Whoever holds the link or code acts as that customer. */
  private actAs(customerId: string): void {
    this.cls.set('actor', { type: AuditActorType.CUSTOMER, id: customerId });
  }

  private async record(
    action: string,
    customerId: string,
    metadata?: Record<string, unknown>,
  ): Promise<void> {
    await this.audit.record({
      action,
      entityType: 'customer',
      entityId: customerId,
      metadata,
      actor: { type: AuditActorType.CUSTOMER, id: customerId },
    });
  }

  private async auditFailure(
    identifier: string,
    customerId: string | null,
    reason: LoginFailure,
  ): Promise<void> {
    const parsed = parseIdentifier(identifier);
    await this.audit.record({
      action: 'auth.login_failed',
      entityType: customerId ? 'customer' : null,
      entityId: customerId,
      metadata: {
        reason,
        // Something that is neither may be a password typed in the wrong field.
        identifier: !parsed
          ? null
          : 'email' in parsed
            ? maskEmail(parsed.email)
            : maskPhone(parsed.phoneE164),
      },
    });
  }
}

function parseIdentifier(value: string): Identifier | null {
  if (value.includes('@')) return { email: value.trim().toLowerCase() };
  const phoneE164 = toPkMobile(value);
  return phoneE164 ? { phoneE164 } : null;
}
