import React from 'react';
import NavBar from '../landingComponents/NavBar';
import ProfileForm from '../common/ProfileForm';
import PageHeader from '../common/PageHeader';
import AccountTabs from '../common/AccountTabs';

const UserProfile = () => (
  <>
    <NavBar />
    <PageHeader eyebrow="Account" title="My Profile" subtitle="Keep your contact details up to date.">
      <AccountTabs />
    </PageHeader>
    <ProfileForm />
  </>
);

export default UserProfile;
