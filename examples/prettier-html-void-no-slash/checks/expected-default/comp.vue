<template>
  <div>
    <Link to="/home" />
    <Input v-model="value" />
    <my-input v-model="value" />
    <br />
    <img :src="url" alt="x" />
    <svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" /></svg>
  </div>
</template>
