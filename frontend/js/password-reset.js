(function () {
  'use strict';

  const params = new URLSearchParams(window.location.search);
  const isAdmin = params.get('type') === 'admin';
  const LOGIN_URL = isAdmin ? 'admin' : 'login';
  const REQUEST_URL = isAdmin ? '/admin/password/request' : '/password/request';
  const RESET_URL = isAdmin ? '/admin/password/reset' : '/password/reset';

  const requestStep = document.getElementById('resetRequestStep');
  const confirmStep = document.getElementById('resetConfirmStep');
  const successStep = document.getElementById('resetSuccessStep');
  const footer = document.getElementById('resetFooter');

  const requestForm = document.getElementById('resetRequestForm');
  const confirmForm = document.getElementById('resetConfirmForm');
  const identifierInput = document.getElementById('resetIdentifier');
  const identifierError = document.getElementById('resetIdentifier-error');
  const otpInput = document.getElementById('resetOtp');
  const otpError = document.getElementById('resetOtp-error');
  const passwordInput = document.getElementById('resetPassword');
  const passwordError = document.getElementById('resetPassword-error');
  const confirmPasswordInput = document.getElementById('resetConfirmPassword');
  const confirmPasswordError = document.getElementById('resetConfirmPassword-error');
  const resendButton = document.getElementById('resetResend');
  const resendLabel = resendButton.querySelector('[data-resend-label]');
  const backButton = document.getElementById('resetBack');

  const alerts = {
    request: {
      box: document.getElementById('reset-request-alert'),
      icon: document.getElementById('reset-request-alert-icon'),
      title: document.getElementById('reset-request-alert-title'),
      message: document.getElementById('reset-request-alert-message')
    },
    confirm: {
      box: document.getElementById('reset-confirm-alert'),
      icon: document.getElementById('reset-confirm-alert-icon'),
      title: document.getElementById('reset-confirm-alert-title'),
      message: document.getElementById('reset-confirm-alert-message')
    }
  };

  let requestPayload = null;
  let requestBusy = false;
  let resetBusy = false;
  let resendBusy = false;
  let resendTimer = null;
  let resendSeconds = 0;

  function configureMode() {
    document.querySelectorAll('[data-reset-login-link]').forEach((link) => {
      link.setAttribute('href', LOGIN_URL);
    });

    if (!isAdmin) return;

    document.querySelectorAll('[data-reset-brand-suffix]').forEach((element) => { element.textContent = 'Admin'; });
    document.querySelectorAll('[data-reset-eyebrow]').forEach((element) => { element.textContent = 'Altfon Admin'; });
    document.querySelectorAll('[data-reset-aside-title]').forEach((element) => { element.textContent = 'Reset your admin password.'; });
    document.querySelectorAll('[data-reset-aside-description]').forEach((element) => {
      element.textContent = 'Enter your administrator username or email and we’ll send a one-time code to the registered email.';
    });
    document.querySelectorAll('[data-reset-contact-copy]').forEach((element) => {
      element.textContent = 'We send the code to the registered email address.';
    });

    document.getElementById('reset-request-title').textContent = 'Reset your admin password';
    document.getElementById('reset-request-description').textContent = 'Enter your administrator username or email and we’ll send a 6-digit reset code to the registered email.';
    document.getElementById('reset-identifier-label').textContent = 'Username or email';
    identifierInput.placeholder = 'Enter username or email';
  }

  function showAlert(key, message, tone, title) {
    const parts = alerts[key];
    const resolvedTone = tone || 'danger';
    const titles = {
      danger: 'Something went wrong',
      warning: 'Please check your details',
      success: 'Done',
      info: 'Check your messages'
    };
    const icons = {
      danger: 'circle-x',
      warning: 'triangle-alert',
      success: 'circle-check',
      info: 'info'
    };

    parts.box.className = `alt-alert alt-alert--${resolvedTone}`;
    parts.box.hidden = false;
    parts.title.textContent = title || titles[resolvedTone] || 'Notice';
    parts.message.textContent = message;
    parts.icon.innerHTML = `<i data-lucide="${icons[resolvedTone] || 'info'}"></i>`;
    Portal.refreshIcons();
  }

  function hideAlert(key) {
    alerts[key].box.hidden = true;
  }

  function updateSteps(stepNumber) {
    document.querySelectorAll('[data-reset-step]').forEach((step) => {
      const number = Number(step.dataset.resetStep);
      step.classList.toggle('is-done', stepNumber > 2 || number < stepNumber);
      step.classList.toggle('is-active', stepNumber <= 2 && number === stepNumber);
      if (stepNumber <= 2 && number === stepNumber) {
        step.setAttribute('aria-current', 'step');
      } else {
        step.removeAttribute('aria-current');
      }
    });
  }

  function validateIdentifier() {
    const value = identifierInput.value.trim();
    if (!value) {
      Portal.setFieldError(identifierInput, identifierError, isAdmin ? 'Enter your username or email.' : 'Enter your phone number or email.');
      return false;
    }
    Portal.setFieldError(identifierInput, identifierError, '');
    return true;
  }

  function validateOtp() {
    if (!/^\d{6}$/.test(otpInput.value.trim())) {
      Portal.setFieldError(otpInput, otpError, 'Enter the 6-digit reset code.');
      return false;
    }
    Portal.setFieldError(otpInput, otpError, '');
    return true;
  }

  function validatePassword() {
    if (!passwordInput.value) {
      Portal.setFieldError(passwordInput, passwordError, 'Enter a new password.');
      return false;
    }
    if (passwordInput.value.length < 8) {
      Portal.setFieldError(passwordInput, passwordError, 'Use at least 8 characters.');
      return false;
    }
    Portal.setFieldError(passwordInput, passwordError, '');
    return true;
  }

  function validateConfirmPassword() {
    if (!confirmPasswordInput.value) {
      Portal.setFieldError(confirmPasswordInput, confirmPasswordError, 'Re-enter your new password.');
      return false;
    }
    if (confirmPasswordInput.value !== passwordInput.value) {
      Portal.setFieldError(confirmPasswordInput, confirmPasswordError, 'Passwords do not match.');
      return false;
    }
    Portal.setFieldError(confirmPasswordInput, confirmPasswordError, '');
    return true;
  }

  function updateResendButton() {
    if (resendSeconds > 0) {
      resendButton.disabled = true;
      resendLabel.textContent = `Resend code in ${resendSeconds}s`;
    } else {
      resendButton.disabled = false;
      resendLabel.textContent = 'Resend code';
    }
  }

  function startResendCooldown(seconds) {
    window.clearInterval(resendTimer);
    resendSeconds = seconds;
    updateResendButton();
    resendTimer = window.setInterval(() => {
      resendSeconds -= 1;
      if (resendSeconds <= 0) {
        resendSeconds = 0;
        window.clearInterval(resendTimer);
      }
      updateResendButton();
    }, 1000);
  }

  function resetConfirmFields() {
    otpInput.value = '';
    passwordInput.value = '';
    confirmPasswordInput.value = '';
    Portal.setFieldError(otpInput, otpError, '');
    Portal.setFieldError(passwordInput, passwordError, '');
    Portal.setFieldError(confirmPasswordInput, confirmPasswordError, '');
  }

  identifierInput.addEventListener('blur', validateIdentifier);
  identifierInput.addEventListener('input', () => {
    hideAlert('request');
    if (identifierInput.getAttribute('aria-invalid') === 'true') validateIdentifier();
  });

  otpInput.addEventListener('input', () => {
    otpInput.value = otpInput.value.replace(/\D/g, '').slice(0, 6);
    hideAlert('confirm');
    if (otpInput.getAttribute('aria-invalid') === 'true') validateOtp();
  });
  otpInput.addEventListener('blur', validateOtp);

  passwordInput.addEventListener('blur', validatePassword);
  passwordInput.addEventListener('input', () => {
    hideAlert('confirm');
    if (passwordInput.getAttribute('aria-invalid') === 'true') validatePassword();
    if (confirmPasswordInput.value && confirmPasswordInput.getAttribute('aria-invalid') === 'true') validateConfirmPassword();
  });

  confirmPasswordInput.addEventListener('blur', validateConfirmPassword);
  confirmPasswordInput.addEventListener('input', () => {
    hideAlert('confirm');
    if (confirmPasswordInput.getAttribute('aria-invalid') === 'true') validateConfirmPassword();
  });

  requestForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (requestBusy) return;

    hideAlert('request');
    if (!validateIdentifier()) {
      identifierInput.focus();
      return;
    }

    const identifier = identifierInput.value.trim();
    const payload = isAdmin
      ? { identifier }
      : (identifier.includes('@') ? { email: identifier } : { phonenumber: identifier });

    requestBusy = true;
    const submitButton = requestForm.querySelector('button[type="submit"]');
    Portal.setButtonLoading(submitButton, true, 'Sending code…');

    try {
      await apiRequest(REQUEST_URL, {
        method: 'POST',
        auth: false,
        retryOnUnauthorized: false,
        body: JSON.stringify(payload)
      });

      requestPayload = payload;
      requestStep.hidden = true;
      confirmStep.hidden = false;
      successStep.hidden = true;
      footer.hidden = false;
      updateSteps(2);
      hideAlert('confirm');
      resetConfirmFields();
      showAlert(
        'confirm',
        'If those details match an account, a 6-digit reset code has been sent to its registered contact details. It expires in 15 minutes.',
        'info',
        'Check your messages'
      );
      startResendCooldown(60);
      window.requestAnimationFrame(() => otpInput.focus());
    } catch (error) {
      showAlert('request', error?.message || 'Could not send the reset code. Try again.', 'danger', 'Could not send code');
    } finally {
      requestBusy = false;
      Portal.setButtonLoading(submitButton, false);
    }
  });

  confirmForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (resetBusy) return;

    hideAlert('confirm');
    const otpOk = validateOtp();
    const passwordOk = validatePassword();
    const confirmOk = validateConfirmPassword();
    if (!otpOk || !passwordOk || !confirmOk) {
      const target = !otpOk ? otpInput : (!passwordOk ? passwordInput : confirmPasswordInput);
      target.focus();
      return;
    }

    resetBusy = true;
    let completed = false;
    const submitButton = confirmForm.querySelector('button[type="submit"]');
    Portal.setButtonLoading(submitButton, true, 'Resetting…');

    try {
      await apiRequest(RESET_URL, {
        method: 'POST',
        auth: false,
        retryOnUnauthorized: false,
        body: JSON.stringify({
          identifier: requestPayload?.identifier ?? requestPayload?.email ?? requestPayload?.phonenumber ?? identifierInput.value.trim(),
          token: otpInput.value.trim(),
          password: passwordInput.value,
          confirm_password: confirmPasswordInput.value
        })
      });

      completed = true;
      window.clearInterval(resendTimer);
      confirmStep.hidden = true;
      successStep.hidden = false;
      requestStep.hidden = true;
      footer.hidden = true;
      updateSteps(3);
      window.scrollTo(0, 0);
      const successTitle = document.getElementById('reset-success-title');
      if (successTitle) {
        successTitle.setAttribute('tabindex', '-1');
        successTitle.focus({ preventScroll: true });
      }
    } catch (error) {
      showAlert('confirm', error?.message || 'Could not reset the password. Try again.', 'danger', 'Could not reset password');
    } finally {
      resetBusy = false;
      if (!completed) Portal.setButtonLoading(submitButton, false);
    }
  });

  resendButton.addEventListener('click', async () => {
    if (resendBusy || resendSeconds > 0 || !requestPayload) return;

    resendBusy = true;
    resendButton.disabled = true;
    resendLabel.textContent = 'Sending…';

    try {
      await apiRequest(REQUEST_URL, {
        method: 'POST',
        auth: false,
        retryOnUnauthorized: false,
        body: JSON.stringify(requestPayload)
      });
      otpInput.value = '';
      Portal.setFieldError(otpInput, otpError, '');
      showAlert('confirm', 'A new 6-digit code has been sent. Use the latest code.', 'success', 'Code resent');
      startResendCooldown(60);
      otpInput.focus();
    } catch (error) {
      showAlert('confirm', error?.message || 'Could not resend the code. Try again.', 'danger', 'Could not resend code');
      startResendCooldown(10);
    } finally {
      resendBusy = false;
      updateResendButton();
    }
  });

  backButton.addEventListener('click', () => {
    confirmStep.hidden = true;
    requestStep.hidden = false;
    successStep.hidden = true;
    footer.hidden = false;
    updateSteps(1);
    hideAlert('confirm');
    resetConfirmFields();
    identifierInput.focus();
  });

  configureMode();
})();
