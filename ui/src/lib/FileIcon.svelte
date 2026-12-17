<script lang="ts">
  // The icon of a file before its name (spec 0031). It only adorns: a screen reader skips it.
  import { fileIconUrl } from './fileIcon';

  let { name }: { name: string } = $props();
</script>

<img class="file-icon" src={fileIconUrl(name)} alt="" width="16" height="16" />

<style>
  .file-icon {
    flex: none;
    width: 16px;
    height: 16px;
  }
</style>
