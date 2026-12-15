<?php

/**
 * @file
 * Creates the example content that configuration can't carry.
 *
 * Run it with: vendor/bin/drush php:script /opt/drupal/content.php
 */

use Drupal\node\Entity\Node;

$node = Node::create([
  'type' => 'page',
  'title' => 'Home',
  'body' => [
    'value' => '<h2>Welcome</h2><p>This is the home page. Log in to see your account.</p>',
    'format' => 'full_html',
  ],
  'status' => 1,
]);
$node->save();

\Drupal::configFactory()->getEditable('system.site')->set('page.front', '/node/' . $node->id())->save();
