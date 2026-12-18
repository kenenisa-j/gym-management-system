export const en = {
  app: {
    name: "Gym Management System",
    shortName: "GMS",
    description: "Web application for managing gym operations and members.",
    copyright: "© 2025 GMS. All rights reserved.",
  },
  home: {
    badge: "Setup Ready",
    title: "Gym Management System",
    subtitle: "The web application scaffold is configured and running.",
    signedInAs: "Signed in",
    roleLabel: "Role",
    permissionsLabel: "Permissions granted",
    identifierLabel: "Contact",
    signOutButton: "Sign out",
    signingOutButton: "Signing out...",
    signOutFailed: "Could not complete sign out. Please try again.",
  },
  auth: {
    brand: {
      shortName: "GMS",
      productName: "Gym Management System",
      tagline:
        "Manage members, attendance, workouts, payments and more — all in one place.",
      features: [
        {
          id: "members",
          title: "Member Management",
          description: "Track members, plans and progress.",
        },
        {
          id: "attendance",
          title: "Attendance Tracking",
          description: "Easy check-in and accurate records.",
        },
        {
          id: "reports",
          title: "Reports & Analytics",
          description: "Insights to grow your business.",
        },
      ],
    },
    signIn: {
      title: "Welcome back!",
      subtitle: "Sign in to your account to continue",
      identifierLabel: "Email address or phone number",
      identifierPlaceholder: "Enter your email or phone number",
      passwordLabel: "Password",
      passwordPlaceholder: "Enter your password",
      showPasswordAriaLabel: "Show password",
      hidePasswordAriaLabel: "Hide password",
      rememberMe: "Remember me",
      forgotPassword: "Forgot password?",
      submitButton: "Sign in",
      submittingButton: "Signing in...",
      roleAccessHeading: "Access is role-based",
      roleSelectionHint:
        "Previewing role access. Your signed-in account determines actual permissions.",
      roles: [
        { code: "owner", label: "Owner" },
        { code: "admin", label: "Admin" },
        { code: "receptionist", label: "Receptionist" },
        { code: "trainer", label: "Trainer" },
        { code: "member", label: "Member" },
      ],
    },
    forgotPassword: {
      title: "Reset your password",
      subtitle:
        "Enter your registered email or phone number to receive a reset code, then confirm your new password.",
      identifierLabel: "Email address or phone number",
      identifierPlaceholder: "Enter your email or phone number",
      requestButton: "Send reset code",
      requestingButton: "Sending code...",
      requestSuccess:
        "If an active account matches that contact, a reset code has been sent.",
      codeLabel: "Verification code",
      codePlaceholder: "Enter verification code",
      newPasswordLabel: "New password",
      newPasswordPlaceholder: "Enter a new password (min 8 characters)",
      confirmButton: "Reset password",
      confirmingButton: "Resetting password...",
      resetSuccess: "Your password has been reset. You can now sign in.",
      backToSignIn: "Back to sign in",
    },
    validation: {
      identifierRequired: "Please enter your email address or phone number.",
      identifierTooShort:
        "Email or phone number must be at least 3 characters.",
      emailInvalid: "Please enter a valid email address.",
      phoneInvalid: "Please enter a valid phone number.",
      passwordRequired: "Please enter your password.",
      codeRequired: "Please enter the verification code.",
      newPasswordMinLength:
        "New password must be at least 8 characters long.",
    },
    errors: {
      INVALID_CREDENTIALS: "Invalid email/phone or password.",
      ACCOUNT_LOCKED:
        "Your account is temporarily locked due to repeated failed attempts. Please try again later.",
      ACCOUNT_DISABLED: "This account is disabled. Please contact your administrator.",
      RATE_LIMITED: "Too many attempts. Please wait a moment and try again.",
      VALIDATION_ERROR: "Please check the highlighted fields and try again.",
      SESSION_REVOKED: "Your session has ended. Please sign in again.",
      TOKEN_EXPIRED: "Your session expired. Please sign in again.",
      INVALID_TOKEN: "Your session is invalid. Please sign in again.",
      TOKEN_REUSE_DETECTED:
        "For your security, this session was signed out. Please sign in again.",
      MISSING_TOKEN: "Please sign in to continue.",
      UNAUTHORIZED: "Please sign in to continue.",
      FORBIDDEN: "You do not have permission to perform this action.",
      INVALID_CODE: "The verification code is invalid or has expired.",
      INVALID_AUTH_CODE: "The verification code is invalid or has expired.",
      AUTH_CODE_LOCKED:
        "Too many verification attempts. Please request a new code later.",
      NETWORK_ERROR:
        "Unable to reach the server. Please verify the API is running and try again.",
      INTERNAL_ERROR: "Something went wrong on the server. Please try again.",
      UNKNOWN_ERROR: "Unable to complete the request. Please try again.",
    },
  },
  shell: {
    brand: {
      shortName: "GMS",
      subtitle: "Gym Suite",
      skipToContent: "Skip to main content",
    },
    navGroups: {
      overview: "Overview",
      frontDesk: "Front Desk",
      finance: "Finance",
      coaching: "Coaching",
      memberPortal: "Member Portal",
      administration: "Administration",
    },
    header: {
      openMenuAriaLabel: "Open navigation menu",
      closeMenuAriaLabel: "Close navigation menu",
      navigationAriaLabel: "Primary navigation",
      searchPlaceholder: "Search pages and modules...",
      searchAriaLabel: "Search pages and modules",
      searchNoResults: "No matching screens available for your permissions.",
      themeToggleToDark: "Switch to dark mode",
      themeToggleToLight: "Switch to light mode",
      notificationsAriaLabel: "View notifications",
      unreadCountSuffix: "unread notifications",
      userMenuAriaLabel: "Open user profile menu",
      permissionsCountLabel: "Active permissions",
      signedInAs: "Signed in as",
      signOut: "Sign out",
      signingOut: "Signing out...",
      signOutFailed: "Could not complete sign out. Please try again.",
    },
    placeholder: {
      badge: "Module Placeholder",
      routeLabel: "Route",
      permissionsRequired: "Required permissions (any of)",
      memberProfileRequired: "Requires an active member profile",
      openAccess: "Available to all signed-in users",
      restrictedTitle: "Access restricted",
      restrictedDescription:
        "Your current account does not hold the required permission codes for this screen.",
      backToDashboard: "Back to Dashboard",
      dashboardTitle: "Dashboard Overview",
      dashboardSubtitle:
        "Authenticated application shell active. Business dashboard modules will be built in upcoming parts.",
      sessionDetailsHeading: "Authenticated Session",
      userLabel: "User",
      contactLabel: "Contact",
      roleLabel: "Role",
      permissionsHeading: "Granted Permissions",
    },
  },
  nav: {
    items: {
      dashboard: {
        label: "Dashboard",
        description: "Summary metrics and role-relevant gym overview.",
      },
      notifications: {
        label: "Notifications",
        description: "System alerts, membership updates, and unread items.",
      },
      members: {
        label: "Members",
        description: "Member directory, profiles, status controls, and notes.",
      },
      plans: {
        label: "Plans & Offers",
        description: "Membership plans, multilingual names, and promotional offers.",
      },
      memberships: {
        label: "Memberships",
        description: "Active subscriptions, renewals, freezes, and expiring plans.",
      },
      attendance: {
        label: "Attendance",
        description: "Today's check-ins, manual entry, and attempt logs.",
      },
      qr: {
        label: "Gym QR Code",
        description: "Active gym check-in QR display and token rotation.",
      },
      payments: {
        label: "Payments & Refunds",
        description: "Payment recording, verification, receipts, and refunds.",
      },
      expenses: {
        label: "Expenses",
        description: "Gym operating expenses, receipts, and void controls.",
      },
      finance: {
        label: "Finance Overview",
        description: "Revenue summary, monthly breakdown, and outstanding balances.",
      },
      reports: {
        label: "Reports & Exports",
        description: "Operational analytics and CSV, XLSX, or PDF exports.",
      },
      trainers: {
        label: "Trainers",
        description: "Trainer profiles, rosters, and member assignments.",
      },
      exercises: {
        label: "Exercise Library",
        description: "Exercises, muscle groups, equipment types, and translations.",
      },
      workoutPlans: {
        label: "Workout Plans",
        description: "Structured weekly workout templates and day routines.",
      },
      assignments: {
        label: "Workout Assignments",
        description: "Assign, pause, resume, or end member workout plans.",
      },
      portal: {
        label: "My Membership & QR",
        description: "Personal membership status, QR check-in, and payments.",
      },
      portalWorkouts: {
        label: "My Workouts & Progress",
        description: "Assigned workouts, workout session logs, and measurements.",
      },
      imports: {
        label: "Member Import",
        description: "Bulk spreadsheet templates, validation preview, and commits.",
      },
      staff: {
        label: "Staff & Roles",
        description: "User accounts, staff profiles, roles, and permissions.",
      },
      settings: {
        label: "Gym Settings",
        description: "Gym profile, opening hours, language, and capacity settings.",
      },
      auditLogs: {
        label: "Audit Log",
        description: "Immutable activity history across staff and system actions.",
      },
    },
  },
} as const;
